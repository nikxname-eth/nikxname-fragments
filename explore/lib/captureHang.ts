import {
  AudioBufferSink,
  AudioBufferSource,
  BufferTarget,
  CanvasSink,
  CanvasSource,
  Input,
  MATROSKA,
  MP4,
  Mp4OutputFormat,
  Output,
  QTFF,
  Quality,
  UrlSource,
  WEBM,
  canEncodeAudio,
  canEncodeVideo,
} from 'mediabunny';
import type { ExploreWork } from '../config/catalog';
import { contrastFinish, type FrameTone } from './frameFinish';
import { isUploadWork, uploadFullBlob } from './fieldUploads';
import { hangFor } from './hang';
import { exportBox } from './hang-layouts';
import { defaultTierId, isVideoWork, mediaTiersFor } from './mediaUrl';

export type { FrameTone };

function resolveFrameTone(frameTone?: FrameTone, pale?: boolean): FrameTone {
  if (frameTone) return frameTone;
  return pale ? 'light' : 'med';
}

export type HangLight = 'gallery' | 'dim' | 'spot' | 'daylight';

type GrainPair = { flat: CanvasImageSource | null; side: CanvasImageSource | null };

let grainLoaded: Promise<GrainPair> | null = null;

function loadGrain(): Promise<GrainPair> {
  if (grainLoaded) return grainLoaded;
  grainLoaded = new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const side = document.createElement('canvas');
      side.width = img.naturalHeight || img.width;
      side.height = img.naturalWidth || img.width;
      const g = side.getContext('2d');
      if (!g || !side.width || !side.height) {
        resolve({ flat: img, side: null });
        return;
      }
      g.translate(side.width / 2, side.height / 2);
      g.rotate(Math.PI / 2);
      g.drawImage(img, -(img.naturalWidth || img.width) / 2, -(img.naturalHeight || img.height) / 2);
      resolve({ flat: img, side });
    };
    img.onerror = () => resolve({ flat: null, side: null });
    img.src = '/garden/frames/brushed-grain.webp';
  });
  return grainLoaded;
}

function paintWallLight(ctx: CanvasRenderingContext2D, w: number, h: number, light: HangLight) {
  if (light === 'gallery') return;
  ctx.save();
  if (light === 'dim') {
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fillRect(0, 0, w, h);
  } else if (light === 'daylight') {
    ctx.fillStyle = 'rgba(214,226,238,0.20)';
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.save();
    ctx.translate(w * 0.5, h * 0.4);
    ctx.scale(1, 1.28);
    const radius = Math.max(w, h) * 0.62;
    const pool = ctx.createRadialGradient(0, 0, radius * 0.08, 0, 0, radius);
    pool.addColorStop(0, 'rgba(255,250,240,0.14)');
    pool.addColorStop(0.34, 'rgba(255,250,240,0.04)');
    pool.addColorStop(0.76, 'rgba(0,0,0,0.28)');
    pool.addColorStop(1, 'rgba(0,0,0,0.40)');
    ctx.fillStyle = pool;
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.restore();
  }
  ctx.restore();
}

function lightColour(light: HangLight): string | null {
  if (light === 'dim') return 'rgba(0,0,0,0.34)';
  if (light === 'daylight') return 'rgba(214,226,238,0.20)';
  if (light === 'spot') return 'rgba(255,246,230,0.10)';
  return null;
}

function paintGrain(
  ctx: CanvasRenderingContext2D,
  frame: FrameRect,
  flat: CanvasImageSource | null,
  side: CanvasImageSource | null,
) {
  if (!flat) return;
  const bands: { img: CanvasImageSource; x: number; y: number; w: number; h: number }[] = [
    { img: flat, x: frame.x, y: frame.y, w: frame.fw, h: frame.my - frame.y },
    { img: flat, x: frame.x, y: frame.my + frame.mh, w: frame.fw, h: frame.y + frame.fh - (frame.my + frame.mh) },
    { img: side || flat, x: frame.x, y: frame.y, w: frame.mx - frame.x, h: frame.fh },
    { img: side || flat, x: frame.mx + frame.mw, y: frame.y, w: frame.x + frame.fw - (frame.mx + frame.mw), h: frame.fh },
  ];
  for (const band of bands) {
    if (band.w < 0.5 || band.h < 0.5) continue;
    const pattern = ctx.createPattern(band.img, 'repeat');
    if (!pattern) continue;
    ctx.save();
    ctx.beginPath();
    ctx.rect(band.x, band.y, band.w, band.h);
    ctx.clip();
    ctx.globalAlpha = 0.09;
    ctx.globalCompositeOperation = 'overlay';
    ctx.fillStyle = pattern;
    ctx.fillRect(band.x, band.y, band.w, band.h);
    ctx.restore();
  }
}

function paintPatina(ctx: CanvasRenderingContext2D, frame: FrameRect, unit: number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(frame.x, frame.y, frame.fw, frame.fh);
  ctx.rect(frame.mx, frame.my, frame.mw, frame.mh);
  ctx.clip('evenodd');
  ctx.strokeStyle = '#3F3B2C';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = 0.32;
  ctx.lineWidth = Math.max(1.5, unit * 1.6);
  ctx.beginPath();
  ctx.moveTo(frame.mx, frame.my + frame.mh);
  ctx.lineTo(frame.mx + frame.mw, frame.my + frame.mh);
  ctx.lineTo(frame.mx + frame.mw, frame.my);
  ctx.stroke();
  const bottom = frame.y + frame.fh - (frame.my + frame.mh);
  const right = frame.x + frame.fw - (frame.mx + frame.mw);
  ctx.globalAlpha = 0.26;
  ctx.lineWidth = Math.max(1, unit);
  ctx.beginPath();
  if (bottom > 2) {
    const y = frame.my + frame.mh + bottom * 0.48;
    ctx.moveTo(frame.x, y);
    ctx.lineTo(frame.x + frame.fw, y);
  }
  if (right > 2) {
    const x = frame.mx + frame.mw + right * 0.48;
    ctx.moveTo(x, frame.y);
    ctx.lineTo(x, frame.y + frame.fh);
  }
  ctx.stroke();
  ctx.restore();
}

function paintBandLight(
  ctx: CanvasRenderingContext2D,
  light: HangLight,
  x: number,
  y: number,
  w: number,
  h: number,
  hole?: { x: number; y: number; w: number; h: number },
) {
  const colour = lightColour(light);
  if (!colour || w < 0.5 || h < 0.5) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  if (hole && hole.w > 0.5 && hole.h > 0.5) ctx.rect(hole.x, hole.y, hole.w, hole.h);
  ctx.clip(hole ? 'evenodd' : 'nonzero');
  ctx.fillStyle = colour;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

const MAX_STILL_EDGE = 3840;
const MAX_VIDEO_EDGE = 1920;
const PROXY = '/api/download';

function even(n: number): number {
  const r = Math.max(2, Math.round(n));
  return r - (r % 2);
}

function isGifUrl(url?: string | null): boolean {
  return Boolean(url && /\.gif(\?|$)/i.test(url));
}

function isLocalUrl(url?: string | null): boolean {
  return Boolean(url && (url.startsWith('blob:') || url.startsWith('data:')));
}

function gifUrlFor(work: ExploreWork): string | null {
  if (isVideoWork(work)) return null;
  const hit = [work.motionUrl, work.coverUrl, work.originCoverUrl, work.mediaUrl].find((u) =>
    isGifUrl(u),
  );
  if (hit) return hit;
  if (work.motionUrl && isLocalUrl(work.motionUrl)) return work.motionUrl;
  return null;
}

function workHasMotion(
  work: ExploreWork,
  media: HTMLImageElement | HTMLVideoElement | null,
): boolean {
  if (media instanceof HTMLVideoElement) return true;
  if (isVideoWork(work)) return true;
  return Boolean(gifUrlFor(work));
}

/** Nearest whole frame rate. 23.976 lands on 24. A true 12 or 29 stays there. */
function snapFps(raw: number): number {
  if (!Number.isFinite(raw) || raw < 0.5) return 0;
  const nearest = Math.round(raw);
  if (nearest >= 1 && nearest <= 60 && Math.abs(raw - nearest) <= 0.35) return nearest;
  return Math.round(Math.min(60, Math.max(1, raw)) * 10) / 10;
}

/** Prefer 1080p/2K for encode — 4K/11K is wasted work at 1920 output. */
function encodeVideoUrl(work: ExploreWork, live?: HTMLVideoElement | null): string {
  const videos = mediaTiersFor(work).filter((t) => t.kind === 'video');
  const prefer =
    videos.find((t) => t.id === '1080') ||
    videos.find((t) => t.id === '2k') ||
    videos.find((t) => t.id === '720') ||
    videos.find((t) => t.id === defaultTierId(videos)) ||
    videos[0];
  return prefer?.url || live?.currentSrc || live?.src || '';
}

export type HangEncodeProgress = {
  fps: number;
  frame: number;
  frameCount: number;
};

export type HangCapturePiece = {
  work: ExploreWork;
  ar: number;
  media: HTMLImageElement | HTMLVideoElement | null;
};

type FrameRect = {
  x: number;
  y: number;
  fw: number;
  fh: number;
  /** Outer edge of the mat, inside the moulding. */
  mx: number;
  my: number;
  mw: number;
  mh: number;
  ix: number;
  iy: number;
  iw: number;
  ih: number;
};

type HangLayout = {
  canvasW: number;
  canvasH: number;
  s: number;
  frames: FrameRect[];
  fromDom?: boolean;
};

function stillUrlFor(work: ExploreWork): string {
  return hangFor(work)?.url || '';
}

function isStillUrl(url: string): boolean {
  return Boolean(url) && !/\.(mp4|webm|mov)(\?|$)/i.test(url);
}

async function canvasFromBlob(blob: Blob): Promise<HTMLCanvasElement | null> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'sync';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('still decode failed'));
      img.src = url;
    });
    if (img.decode) {
      try {
        await img.decode();
      } catch {
        /* draw anyway */
      }
    }
    if (!img.naturalWidth || !img.naturalHeight) return null;
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d', { alpha: false });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    return c;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function bitmapFromProxy(url: string): Promise<HTMLCanvasElement | ImageBitmap | null> {
  if (!url || !isStillUrl(url)) return null;
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 25_000);
  try {
    const res = isLocalUrl(url)
      ? await fetch(url, { signal: ctrl.signal })
      : await fetch(`${PROXY}?url=${encodeURIComponent(url)}&name=hang-still.jpg`, { signal: ctrl.signal });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.size || blob.type.startsWith('video/') || blob.type.startsWith('text/')) {
      return null;
    }
    try {
      const bmp = await Promise.race([
        createImageBitmap(blob),
        new Promise<ImageBitmap>((_, reject) => {
          ctrl.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
        }),
      ]);
      if (bmp.width > 1 && bmp.height > 1) return downscaleSource(bmp);
    } catch {
      /* some GIFs / HEIC fail createImageBitmap, and a phone may stall on a master */
    }
    if (ctrl.signal.aborted) return null;
    const drawn = await canvasFromBlob(blob);
    return drawn ? rasterize(drawn) : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

function downscaleSource(src: Source): HTMLCanvasElement | ImageBitmap | null {
  const snap = rasterize(src);
  if (src instanceof ImageBitmap && 'close' in src) src.close();
  return snap;
}

function liveFrame(
  el: HTMLImageElement | HTMLVideoElement,
): HTMLCanvasElement | null {
  try {
    const w =
      'videoWidth' in el && el.videoWidth
        ? el.videoWidth
        : (el as HTMLImageElement).naturalWidth;
    const h =
      'videoHeight' in el && el.videoHeight
        ? el.videoHeight
        : (el as HTMLImageElement).naturalHeight;
    if (!w || !h) return null;
    if ('complete' in el && el instanceof HTMLImageElement && !el.complete) return null;
    const scale = Math.min(1, 1920 / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const ctx = c.getContext('2d', { alpha: false });
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(el, 0, 0, cw, ch);
    ctx.getImageData(0, 0, 1, 1);
    return c;
  } catch {
    return null;
  }
}

type Source = CanvasImageSource & { width?: number; height?: number };

function rasterize(src: Source): HTMLCanvasElement | null {
  const { w, h } = sourceSize(src);
  if (!w || !h) return null;
  const max = 1920;
  const scale = Math.min(1, max / Math.max(w, h));
  const cw = Math.max(2, Math.round(w * scale));
  const ch = Math.max(2, Math.round(h * scale));
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext('2d', { alpha: false });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, cw, ch);
  return c;
}

async function loadHangStill(work: ExploreWork): Promise<Source | null> {
  if (isUploadWork(work)) {
    const blob = uploadFullBlob(work.id);
    if (!blob) return null;
    try {
      return await createImageBitmap(blob);
    } catch {
      return null;
    }
  }
  const url = stillUrlFor(work);
  if (!url) return null;
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 25_000);
  try {
    const path = url.split('#')[0].split('?')[0];
    const res = await fetch(`${PROXY}?f=${encodeURIComponent(path)}&name=hang-still.jpg`, { signal: ctrl.signal });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.size || blob.type.startsWith('text/')) return null;
    const bmp = await createImageBitmap(blob);
    if (bmp.width < 2 || bmp.height < 2) {
      bmp.close();
      return null;
    }
    return bmp;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function stillSource(piece: HangCapturePiece): Promise<Source | null> {
  return loadHangStill(piece.work);
}

function sourceSize(src: Source): { w: number; h: number } {
  if (src instanceof HTMLVideoElement) {
    return { w: src.videoWidth || src.width, h: src.videoHeight || src.height };
  }
  if (src instanceof HTMLImageElement) {
    return { w: src.naturalWidth || src.width, h: src.naturalHeight || src.height };
  }
  return { w: src.width || 1, h: src.height || 1 };
}

function openingFit(piece: HangCapturePiece | undefined): 'cover' | 'contain' {
  const el = piece?.media;
  if (el) {
    try {
      if (getComputedStyle(el).objectFit === 'cover') return 'cover';
    } catch {
      /* the mat is contain */
    }
  }
  return 'contain';
}

function drawContain(
  ctx: CanvasRenderingContext2D,
  src: Source,
  x: number,
  y: number,
  w: number,
  h: number,
  fit = 1,
  mode: 'cover' | 'contain' = 'contain',
) {
  const { w: iw, h: ih } = sourceSize(src);
  if (!iw || !ih || !w || !h) return;
  const fill = mode === 'cover' ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih);
  const s = fill * (Number.isFinite(fit) && fit > 0 ? fit : 1);
  const dw = iw * s;
  const dh = ih * s;
  ctx.drawImage(src, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

export type HangFile = {
  blob: Blob;
  filename: string;
};

function saveBlob(blob: Blob, filename: string) {
  if (!blob.size) throw new Error('Empty file');
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

/** Phone video, held until a fresh tap. The File carries the .mp4 name and video/mp4 type. */
export function stagePhoneVideo(file: HangFile): HangFile {
  const filename = file.filename.toLowerCase().endsWith('.mp4')
    ? file.filename
    : `${file.filename.replace(/\.(jpg|jpeg|png|webm)$/i, '')}.mp4`;
  if (file.blob instanceof File && file.blob.name === filename && file.blob.type === 'video/mp4') {
    return { blob: file.blob, filename };
  }
  return { blob: new File([file.blob], filename, { type: 'video/mp4' }), filename };
}

/**
 * Download a prepared video from the tap itself.
 * Callers must not await or fetch before this. The object URL is revoked on the same delay as other hang downloads.
 */
export function downloadPreparedFile(file: File): void {
  saveBlob(file, file.name);
}

type SaveHandle = {
  createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
};

type DownloadWindow = Window & {
  showSaveFilePicker?: (options: {
    suggestedName?: string;
    startIn?: 'downloads';
    types?: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<SaveHandle>;
};

function pickerTypes(filename: string) {
  const video = filename.endsWith('.mp4');
  const type = video ? 'video/mp4' : 'image/jpeg';
  const ext = video ? '.mp4' : '.jpg';
  return [{ description: 'Hang', accept: { [type]: [ext] } }];
}

async function writeHandle(handle: SaveHandle, blob: Blob) {
  if (!blob.size) throw new Error('Empty file');
  const writable = await handle.createWritable();
  await writable.write(blob);
  await writable.close();
}

/** The save box, aimed at Downloads. A rejected options bag is tried once without it. */
async function openSavePicker(filename: string): Promise<SaveHandle> {
  const picker = (window as DownloadWindow).showSaveFilePicker;
  if (!picker) throw new DOMException('No save box', 'NotSupportedError');
  try {
    return await picker({
      suggestedName: filename,
      startIn: 'downloads',
      types: pickerTypes(filename),
    });
  } catch (err) {
    if (err instanceof DOMException && (err.name === 'AbortError' || err.name === 'NotAllowedError')) throw err;
    return picker({ suggestedName: filename });
  }
}

/**
 * Asks the browser to put a finished hang in Downloads.
 * The save box opens once the file exists. Closing that box is `cancelled`.
 * A browser without the box gets the file by a download link.
 */
export async function deliverHangFile(file: HangFile): Promise<'saved' | 'cancelled'> {
  if (!file.blob.size) throw new Error('Empty file');
  const picker = (window as DownloadWindow).showSaveFilePicker;
  const tapStillLive = navigator.userActivation?.isActive ?? false;
  if (picker && tapStillLive) {
    try {
      await writeHandle(await openSavePicker(file.filename), file.blob);
      return 'saved';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
    }
  }
  saveBlob(file.blob, file.filename);
  return 'saved';
}

export function hangSaveIsPhone(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(pointer: coarse), (max-width: 820px)').matches;
}

/** Second tap on a phone. One file is shared when the browser accepts it, otherwise downloaded. */
export async function deliverPhoneFiles(files: HangFile[]): Promise<'saved' | 'cancelled'> {
  const list = files.filter((file) => file.blob.size);
  if (!list.length) throw new Error('Empty file');
  const shareFiles = list.map(
    (file) => new File([file.blob], file.filename, { type: file.blob.type || 'image/jpeg' }),
  );
  const nav = navigator as Navigator & { canShare?: (data: { files?: File[] }) => boolean };
  if (list.length === 1 && typeof nav.canShare === 'function') {
    let accepted = false;
    try {
      accepted = nav.canShare({ files: shareFiles });
    } catch {
      accepted = false;
    }
    if (accepted) {
      try {
        await navigator.share({ files: shareFiles });
        return 'saved';
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
        saveBlob(list[0].blob, list[0].filename);
        return 'saved';
      }
    }
  }
  for (let i = 0; i < list.length; i++) {
    if (list.length > 1 && i > 0) await new Promise((resolve) => window.setTimeout(resolve, 400));
    saveBlob(list[i].blob, list[i].filename);
  }
  return 'saved';
}

function measureFromWall(wall: HTMLElement, maxW: number, maxH: number): HangLayout | null {
  const wr = wall.getBoundingClientRect();
  if (wr.width < 48 || wr.height < 48) return null;
  const slots = [...wall.querySelectorAll('[data-slot]')];
  if (!slots.length) return null;
  const scale = Math.min(maxW / wr.width, maxH / wr.height);
  const canvasW = even(wr.width * scale);
  const canvasH = even(wr.height * scale);
  const s = canvasW / wr.width;
  const frames: FrameRect[] = slots.map((slot) => {
    const frame = slot.querySelector('.ex-arrange-frame') as HTMLElement | null;
    const matEl = slot.querySelector('.ex-arrange-mat') as HTMLElement | null;
    const media = slot.querySelector('.ex-arrange-mat img, .ex-arrange-mat video, img, video') as
      | HTMLElement
      | null;
    const fr = (frame || slot).getBoundingClientRect();
    const matR = (matEl || media || frame || slot).getBoundingClientRect();
    const mr = (media || frame || slot).getBoundingClientRect();
    return {
      x: (fr.left - wr.left) * s,
      y: (fr.top - wr.top) * s,
      fw: fr.width * s,
      fh: fr.height * s,
      mx: (matR.left - wr.left) * s,
      my: (matR.top - wr.top) * s,
      mw: matR.width * s,
      mh: matR.height * s,
      ix: (mr.left - wr.left) * s,
      iy: (mr.top - wr.top) * s,
      iw: mr.width * s,
      ih: mr.height * s,
    };
  });
  return { canvasW, canvasH, s, frames, fromDom: true };
}

/** Screen pixels, before the export margin and scale. */
function measureScreen(wall: HTMLElement): HangLayout | null {
  const wr = wall.getBoundingClientRect();
  if (wr.width < 48 || wr.height < 48) return null;
  const slots = [...wall.querySelectorAll('[data-slot]')];
  if (!slots.length) return null;
  const frames: FrameRect[] = slots.map((slot) => {
    const frame = slot.querySelector('.ex-arrange-frame') as HTMLElement | null;
    const matEl = slot.querySelector('.ex-arrange-mat') as HTMLElement | null;
    const media = slot.querySelector('.ex-arrange-mat img, .ex-arrange-mat video, img, video') as
      | HTMLElement
      | null;
    const fr = (frame || slot).getBoundingClientRect();
    const matR = (matEl || media || frame || slot).getBoundingClientRect();
    const mr = (media || frame || slot).getBoundingClientRect();
    return {
      x: fr.left - wr.left,
      y: fr.top - wr.top,
      fw: fr.width,
      fh: fr.height,
      mx: matR.left - wr.left,
      my: matR.top - wr.top,
      mw: matR.width,
      mh: matR.height,
      ix: mr.left - wr.left,
      iy: mr.top - wr.top,
      iw: mr.width,
      ih: mr.height,
    };
  });
  return { canvasW: wr.width, canvasH: wr.height, s: 1, frames, fromDom: true };
}

function applyExportBox(screen: HangLayout, box: ReturnType<typeof exportBox>): HangLayout {
  const s = box.s;
  const shift = (n: number, axis: 'x' | 'y') => (n + (axis === 'x' ? box.ox : box.oy)) * s;
  return {
    canvasW: box.canvasW,
    canvasH: box.canvasH,
    s,
    fromDom: true,
    frames: screen.frames.map((f) => ({
      x: shift(f.x, 'x'),
      y: shift(f.y, 'y'),
      fw: f.fw * s,
      fh: f.fh * s,
      mx: shift(f.mx, 'x'),
      my: shift(f.my, 'y'),
      mw: f.mw * s,
      mh: f.mh * s,
      ix: shift(f.ix, 'x'),
      iy: shift(f.iy, 'y'),
      iw: f.iw * s,
      ih: f.ih * s,
    })),
  };
}

function stackedLayout(
  wallEl: HTMLElement | null | undefined,
  rows: number,
  target: { long: number; pixels: number; minLong?: number },
): HangLayout {
  if (!wallEl) throw new Error('Could not measure this hang. Try Save again.');
  const screen = measureScreen(wallEl);
  if (!screen) throw new Error('Could not measure this hang. Try Save again.');
  return applyExportBox(screen, exportBox({ w: screen.canvasW, h: screen.canvasH }, { rows }, target));
}

/**
 * X shows one post in full up to 2:1. Wider hangs, a pentaptych especially,
 * gain wall above and below until they sit inside that ratio. Every hang
 * also keeps the extra 15% of wall when it is already narrow enough.
 */
const X_WIDE = 2;

function evenCeil(n: number): number {
  const r = Math.max(2, Math.ceil(n));
  return r % 2 === 0 ? r : r + 1;
}

function presentExport(layout: HangLayout): HangLayout {
  let nextH = Math.max(layout.canvasH, layout.canvasH * 1.15, layout.canvasW / X_WIDE);
  nextH = evenCeil(nextH);
  if (layout.canvasW / nextH > X_WIDE) nextH += 2;
  const dy = (nextH - layout.canvasH) / 2;
  return {
    ...layout,
    canvasH: nextH,
    frames: layout.frames.map((f) => ({
      ...f,
      y: f.y + dy,
      my: f.my + dy,
      iy: f.iy + dy,
    })),
  };
}

/** iOS drops toBlob once a canvas passes about 16 megapixels. Stay under that. */
const STILL_PIXELS = 11_000_000;

function fitPixelBudget(layout: HangLayout, maxPixels: number): HangLayout {
  const pixels = layout.canvasW * layout.canvasH;
  if (pixels <= maxPixels) return layout;
  return scaleLayout(layout, Math.sqrt(maxPixels / pixels));
}

function scaleLayout(layout: HangLayout, k: number): HangLayout {
  if (Math.abs(k - 1) < 0.001) return layout;
  return {
    canvasW: even(layout.canvasW * k),
    canvasH: even(layout.canvasH * k),
    s: layout.s * k,
    fromDom: layout.fromDom,
    frames: layout.frames.map((f) => ({
      x: f.x * k,
      y: f.y * k,
      fw: f.fw * k,
      fh: f.fh * k,
      mx: f.mx * k,
      my: f.my * k,
      mw: f.mw * k,
      mh: f.mh * k,
      ix: f.ix * k,
      iy: f.iy * k,
      iw: f.iw * k,
      ih: f.ih * k,
    })),
  };
}

function computeLayout(
  pieces: HangCapturePiece[],
  hang: number,
  step: 0 | 1 | 2,
  maxW: number,
  maxH: number,
  matDepth?: 0 | 1 | 2,
): HangLayout {
  const artH = 1800;
  const moulding = Math.max(18, Math.round(artH * 0.028));
  const depth = matDepth ?? 1;
  const matRatio = depth === 0 ? 0.008 : depth === 2 ? 0.048 : 0.016;
  const mat = Math.max(8, Math.round(artH * matRatio));
  const gap = artH * (0.01 + 0.1 * (1 - hang));
  const chrome = (moulding + mat) * 2;
  const widths = pieces.map((p) => artH * p.ar);
  const hangW = widths.reduce((n, w) => n + w + chrome, 0) + gap * (pieces.length - 1);
  const hangH = artH + chrome;
  const pad = [0.1, 0.18, 0.28][step] ?? 0.1;
  const multi = pieces.length >= 2;
  const side = pad * (multi ? 1.55 : 2);
  const vert = pad * (multi ? 2.2 : 1.35) + (multi ? 0.16 : 0);
  let canvasW = hangW * (1 + side);
  let canvasH = hangH * (1 + vert);
  const scale = Math.min(1, maxW / canvasW, maxH / canvasH);
  canvasW = Math.round(canvasW * scale);
  canvasH = Math.round(canvasH * scale);
  canvasW -= canvasW % 2;
  canvasH -= canvasH % 2;

  const s = scale;
  const x0 = (canvasW - hangW * s) / 2;
  const y0 = (canvasH - hangH * s) / 2;
  const frames: FrameRect[] = [];
  let x = x0;
  for (let i = 0; i < pieces.length; i++) {
    const artW = widths[i] * s;
    const aH = artH * s;
    const moul = moulding * s;
    const mt = mat * s;
    const fw = artW + (moul + mt) * 2;
    const fh = aH + (moul + mt) * 2;
    frames.push({
      x,
      y: y0,
      fw,
      fh,
      mx: x + moul,
      my: y0 + moul,
      mw: fw - moul * 2,
      mh: fh - moul * 2,
      ix: x + moul + mt,
      iy: y0 + moul + mt,
      iw: fw - (moul + mt) * 2,
      ih: fh - (moul + mt) * 2,
    });
    x += fw + gap * s;
  }
  return { canvasW, canvasH, s, frames };
}

function fillWall(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  wallColor: string,
  wallPaper: CanvasImageSource | null | undefined,
) {
  ctx.fillStyle = wallColor;
  ctx.fillRect(0, 0, w, h);
  if (!wallPaper) return;
  const iw =
    wallPaper instanceof HTMLImageElement
      ? wallPaper.naturalWidth || wallPaper.width
      : wallPaper instanceof HTMLCanvasElement
        ? wallPaper.width
        : (wallPaper as ImageBitmap).width || 0;
  const ih =
    wallPaper instanceof HTMLImageElement
      ? wallPaper.naturalHeight || wallPaper.height
      : wallPaper instanceof HTMLCanvasElement
        ? wallPaper.height
        : (wallPaper as ImageBitmap).height || 0;
  if (!iw || !ih) return;
  if (wallPaper instanceof HTMLImageElement && !canvasSafe(wallPaper)) return;
  const s = Math.max(w / iw, h / ih);
  const dw = iw * s;
  const dh = ih * s;
  ctx.drawImage(wallPaper, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

function paintHang(
  ctx: CanvasRenderingContext2D,
  layout: HangLayout,
  pieces: HangCapturePiece[],
  sources: (Source | null)[],
  wallColor: string,
  frameTone: FrameTone,
  wallPaper?: CanvasImageSource | null,
  fit = 1,
  matColor?: string | null,
  light: HangLight = 'gallery',
  matNone = false,
  grain: GrainPair = { flat: null, side: null },
) {
  fillWall(ctx, layout.canvasW, layout.canvasH, wallColor, wallPaper);
  paintWallLight(ctx, layout.canvasW, layout.canvasH, light);
  const finish = contrastFinish(frameTone, wallColor);
  const floated = frameTone === 'float';
  const { s, frames } = layout;
  for (let i = 0; i < pieces.length; i++) {
    const measured = frames[i];
    const f = floated
      ? {
          ...measured,
          x: matNone ? measured.ix : measured.mx,
          y: matNone ? measured.iy : measured.my,
          fw: matNone ? measured.iw : measured.mw,
          fh: matNone ? measured.ih : measured.mh,
          mx: matNone ? measured.ix : measured.mx,
          my: matNone ? measured.iy : measured.my,
          mw: matNone ? measured.iw : measured.mw,
          mh: matNone ? measured.ih : measured.mh,
        }
      : measured;
    // Same cast as the wall: a long soft shadow down-right, then a short contact shadow.
    // `s` is canvas pixels per screen pixel when the hang was measured off the page.
    const unit = layout.fromDom ? Math.max(1, s) : Math.max(1, Math.abs(f.mx - f.x) / 14 || 1);
    const cast = (ox: number, oy: number, blur: number, color: string, fill: string) => {
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = blur * unit;
      ctx.shadowOffsetX = ox * unit;
      ctx.shadowOffsetY = oy * unit;
      ctx.fillStyle = fill;
      ctx.fillRect(f.x, f.y, f.fw, f.fh);
      ctx.restore();
    };
    const caster = floated
      ? matNone
        ? wallColor
        : matColor || finish.mat
      : finish.metal[finish.metal.length - 1]?.[1] || '#141416';
    cast(9, 22, 36, 'rgba(10,6,8,0.22)', caster);
    cast(2, 5, 10, 'rgba(10,6,8,0.1)', caster);
    if (frameTone === 'dark') cast(0, 2, 6, 'rgba(0,0,0,0.40)', caster);

    // Dark's highlight lip is 1.5px on the desktop frame and 1px from 720px down, matching the screen rule.
    const darkLipPx =
      frameTone === 'dark' && typeof window !== 'undefined' && window.matchMedia('(max-width: 720px)').matches
        ? 1
        : 1.5;
    const lip = Math.max(1, frameTone === 'dark' ? unit * darkLipPx : unit);
    if (!floated) {
      const dx = Math.sin((155 * Math.PI) / 180);
      const dy = -Math.cos((155 * Math.PI) / 180);
      const metal = ctx.createLinearGradient(
        f.x + f.fw * 0.5 - dx * f.fw,
        f.y + f.fh * 0.5 - dy * f.fh,
        f.x + f.fw * 0.5 + dx * f.fw,
        f.y + f.fh * 0.5 + dy * f.fh,
      );
      for (const [stop, color] of finish.metal) metal.addColorStop(stop, color);
      ctx.fillStyle = metal;
      ctx.fillRect(f.x, f.y, f.fw, f.fh);

      ctx.save();
      ctx.beginPath();
      ctx.rect(f.x, f.y, f.fw, f.fh);
      ctx.clip();
      ctx.beginPath();
      ctx.moveTo(f.x + lip, f.y + f.fh - lip * 3);
      ctx.lineTo(f.x + lip, f.y + lip);
      ctx.lineTo(f.x + f.fw - lip * 3, f.y + lip);
      ctx.strokeStyle = finish.highlight;
      ctx.lineWidth = frameTone === 'dark' ? Math.max(darkLipPx, lip) : lip;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(f.x + lip * 2, f.y + f.fh - lip);
      ctx.lineTo(f.x + f.fw - lip, f.y + f.fh - lip);
      ctx.lineTo(f.x + f.fw - lip, f.y + lip * 2);
      ctx.strokeStyle = finish.shade;
      ctx.lineWidth = lip * 2;
      ctx.stroke();
      ctx.restore();

      if (frameTone === 'dark' || frameTone === 'bronze') paintGrain(ctx, f, grain.flat, grain.side);
      if (frameTone === 'bronze') paintPatina(ctx, f, unit);
      paintBandLight(ctx, light, f.x, f.y, f.fw, f.fh, { x: f.mx, y: f.my, w: f.mw, h: f.mh });
    }

    if (!matNone) {
      ctx.fillStyle = matColor || finish.mat;
      ctx.fillRect(f.mx, f.my, f.mw, f.mh);
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      const matLine = Math.max(1, unit);
      ctx.lineWidth = matLine;
      ctx.strokeRect(f.mx + matLine / 2, f.my + matLine / 2, Math.max(1, f.mw - matLine), Math.max(1, f.mh - matLine));
      paintBandLight(ctx, light, f.mx, f.my, f.mw, f.mh, { x: f.ix, y: f.iy, w: f.iw, h: f.ih });
    }
  }
  paintOpenings(ctx, layout, pieces, sources, fit);
}

function paintOpenings(
  ctx: CanvasRenderingContext2D,
  layout: HangLayout,
  pieces: HangCapturePiece[],
  sources: (Source | null)[],
  fit: number,
) {
  layout.frames.forEach((f, i) => {
    const src = sources[i];
    if (!src || src instanceof HTMLVideoElement) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(f.ix, f.iy, f.iw, f.ih);
    ctx.clip();
    drawContain(ctx, src, f.ix, f.iy, f.iw, f.ih, fit, openingFit(pieces[i]));
    ctx.restore();
  });
}

function hangHasMotion(pieces: HangCapturePiece[]): boolean {
  return pieces.some((p) => workHasMotion(p.work, p.media));
}

function canvasSafe(src: CanvasImageSource): boolean {
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    const ctx = c.getContext('2d');
    if (!ctx) return false;
    ctx.drawImage(src, 0, 0, 2, 2);
    ctx.getImageData(0, 0, 1, 1);
    return true;
  } catch {
    return false;
  }
}

/** Same-origin files are read directly. Everything else comes through the download proxy, which forwards Range. */
function readableUrl(url: string): string {
  if (url.startsWith('blob:') || url.startsWith('data:') || url.startsWith('/')) return url;
  try {
    if (new URL(url, location.origin).origin === location.origin) return url;
  } catch {
    /* proxy below */
  }
  return `${PROXY}?url=${encodeURIComponent(url)}&name=hang.mp4`;
}

type Reel = {
  sink: CanvasSink;
  input: Input;
  duration: number;
  fps: number;
  dispose: () => void;
};

/** Decode the file itself. The on-screen video is never drawn, so a cross-origin element cannot taint the export. */
async function openReel(url: string): Promise<Reel | null> {
  if (!url) return null;
  const input = new Input({
    formats: VIDEO_INPUTS,
    source: new UrlSource(readableUrl(url)),
  });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) {
      input.dispose();
      return null;
    }
    const [duration, stats] = await Promise.all([
      track.computeDuration(),
      track.computePacketStats(48).catch(() => null),
    ]);
    const fps = snapFps(stats?.averagePacketRate ?? 0) || 24;
    return {
      sink: new CanvasSink(track, { poolSize: 2, alpha: false }),
      input,
      duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
      fps,
      dispose: () => input.dispose(),
    };
  } catch {
    input.dispose();
    return null;
  }
}

function loopedTimestamps(duration: number, frameCount: number, fps: number): number[] {
  const span = duration > 0.05 ? duration : 1 / fps;
  const last = Math.max(0, span - 1 / fps / 2);
  const times: number[] = [];
  for (let i = 0; i < frameCount; i++) {
    times.push(Math.min(((i / fps) % span + span) % span, last));
  }
  return times;
}

type GifFeed = {
  bitmaps: ImageBitmap[];
  starts: number[];
  duration: number;
  fps: number;
  cleanup: () => void;
};

async function decodeGifFeed(url: string): Promise<GifFeed | null> {
  const Decoder = (window as unknown as { ImageDecoder?: new (init: { data: BufferSource; type: string }) => {
    decode: (opts: { frameIndex: number }) => Promise<{ image: VideoFrame; duration?: number }>;
    tracks: { selectedTrack?: { frameCount: number } };
    complete: Promise<void>;
  } }).ImageDecoder;
  if (!Decoder) return null;
  try {
    const res = isLocalUrl(url)
      ? await fetch(url)
      : await fetch(`${PROXY}?url=${encodeURIComponent(url)}&name=hang.gif`);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    const decoder = new Decoder({ data: buf, type: 'image/gif' });
    await decoder.complete?.catch(() => undefined);
    const count = decoder.tracks.selectedTrack?.frameCount ?? 0;
    if (count < 2) return null;
    const bitmaps: ImageBitmap[] = [];
    const starts: number[] = [];
    let t = 0;
    for (let i = 0; i < count; i++) {
      const frame = await decoder.decode({ frameIndex: i });
      const delay = Math.max(0.02, (frame.duration ?? 100_000) / 1_000_000);
      starts.push(t);
      t += delay;
      bitmaps.push(await createImageBitmap(frame.image));
      frame.image.close();
    }
    const duration = t || count / 12;
    const fps = snapFps(count / duration);
    return {
      bitmaps,
      starts,
      duration,
      fps,
      cleanup: () => bitmaps.forEach((b) => b.close()),
    };
  } catch {
    return null;
  }
}

function gifBitmapAt(feed: GifFeed, time: number): ImageBitmap {
  const u = ((time % feed.duration) + feed.duration) % feed.duration;
  let i = 0;
  while (i + 1 < feed.starts.length && feed.starts[i + 1] <= u) i += 1;
  return feed.bitmaps[i];
}

const VIDEO_INPUTS = [MP4, QTFF, WEBM, MATROSKA];

/**
 * Prefer a shared master length over the browser's duration, which often
 * lands a frame long or short. Voices Of Time is 6.000s at 24fps.
 */
export function cutSeconds(nativeSeconds: Array<number | undefined>, measured: number): number {
  if (!nativeSeconds.length) return measured;
  const cuts = nativeSeconds.filter((n): n is number => typeof n === 'number' && n > 0);
  if (cuts.length !== nativeSeconds.length) return measured;
  const cut = cuts[0];
  if (cuts.some((n) => Math.abs(n - cut) > 0.001)) return measured;
  return cut;
}

/** Encode length from the hung videos' own durations (X: 0.5–140s). */
function hangSeconds(durs: number[]): number {
  const longest = durs.reduce((n, d) => Math.max(n, d), 0);
  if (longest <= 0) return 4;
  if (longest <= 1.2) {
    const loops = Math.max(3, Math.round(4 / longest));
    return Math.min(8, Math.max(2.5, Math.round(longest * loops * 10) / 10));
  }
  if (longest < 2.5) return 2.5;
  return Math.min(140, longest);
}

function silentStereo(seconds: number): AudioBuffer {
  const rate = 44100;
  const frames = Math.max(1, Math.round(rate * seconds));
  const buffer = new AudioBuffer({
    length: frames,
    numberOfChannels: 2,
    sampleRate: rate,
  });
  return buffer;
}

function audible(buffer: AudioBuffer): boolean {
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i += 48) {
      if (data[i] > 0.0008 || data[i] < -0.0008) return true;
    }
  }
  return false;
}

function joinStereo(parts: AudioBuffer[]): AudioBuffer | null {
  const usable = parts.filter((part) => part.length > 0);
  if (!usable.length) return null;
  const rate = usable[0].sampleRate;
  if (usable.some((part) => part.sampleRate !== rate)) return null;
  const length = usable.reduce((n, part) => n + part.length, 0);
  const joined = new AudioBuffer({ length, numberOfChannels: 2, sampleRate: rate });
  let offset = 0;
  for (const part of usable) {
    const left = part.getChannelData(0);
    const right = part.numberOfChannels > 1 ? part.getChannelData(1) : left;
    joined.getChannelData(0).set(left, offset);
    joined.getChannelData(1).set(right, offset);
    offset += part.length;
  }
  return audible(joined) ? joined : null;
}

/** Trim or loop one decoded track so it lasts exactly `seconds`. */
function stereoSpan(source: AudioBuffer, seconds: number): AudioBuffer {
  const rate = source.sampleRate;
  const frames = Math.max(1, Math.round(rate * seconds));
  const out = new AudioBuffer({ length: frames, numberOfChannels: 2, sampleRate: rate });
  const left = source.getChannelData(0);
  const right = source.numberOfChannels > 1 ? source.getChannelData(1) : left;
  const n = source.length;
  const a = out.getChannelData(0);
  const b = out.getChannelData(1);
  for (let i = 0; i < frames; i++) {
    const j = i % n;
    a[i] = left[j];
    b[i] = right[j];
  }
  return out;
}

function floorEven(n: number): number {
  return Math.max(2, Math.floor(n / 2) * 2);
}

async function ensureEncodeSize(
  w: number,
  h: number,
  rows = 1,
): Promise<{ w: number; h: number; bitrate: number }> {
  const width = even(w);
  const height = even(h);
  const pixels = width * height;
  const bitrate = pixels > 1_800_000 ? 6_000_000 : pixels > 900_000 ? 5_000_000 : 4_000_000;
  const videoQ = new Quality({ bitrate, bitrateMode: 'constant' });
  if (await canEncodeVideo('avc', { width, height, quality: videoQ })) {
    return { w: width, h: height, bitrate };
  }
  if (rows > 1) {
    const long = Math.max(width, height);
    let scale = Math.min(1920 / long, 1);
    if (width * height * scale * scale > 2_073_600) scale = Math.sqrt(2_073_600 / (width * height));
    const sw = floorEven(width * scale);
    const sh = floorEven(height * scale);
    const nextPixels = sw * sh;
    const nextRate = nextPixels > 1_800_000 ? 6_000_000 : nextPixels > 900_000 ? 5_000_000 : 4_000_000;
    const nextQ = new Quality({ bitrate: nextRate, bitrateMode: 'constant' });
    if (await canEncodeVideo('avc', { width: sw, height: sh, quality: nextQ })) {
      return { w: sw, h: sh, bitrate: nextRate };
    }
    throw new Error('This browser cannot encode H.264. Try Chrome or Safari 17+.');
  }
  const scale = Math.min(1920 / width, 1080 / height, 1);
  const sw = even(width * scale);
  const sh = even(height * scale);
  if (await canEncodeVideo('avc', { width: sw, height: sh, quality: videoQ })) {
    return { w: sw, h: sh, bitrate: 5_000_000 };
  }
  throw new Error('This browser cannot encode H.264. Try Chrome or Safari 17+.');
}

type MotionFeed = {
  still: Source | null;
  reel: Reel | null;
  gif: GifFeed | null;
  cleanup: () => void;
};

async function motionFeedFor(piece: HangCapturePiece): Promise<MotionFeed> {
  const live = piece.media instanceof HTMLVideoElement ? piece.media : null;
  const mp4 = encodeVideoUrl(piece.work, live);
  const moving = Boolean(live) || isVideoWork(piece.work);
  if (moving && mp4) {
    const reel = await openReel(mp4);
    if (reel) {
      const still = await stillSource(piece);
      return { still, reel, gif: null, cleanup: () => reel.dispose() };
    }
  }
  if (!moving) {
    const gifUrl = gifUrlFor(piece.work);
    if (gifUrl) {
      const gif = await decodeGifFeed(gifUrl);
      if (gif) {
        return { still: gif.bitmaps[0], reel: null, gif, cleanup: gif.cleanup };
      }
    }
  }
  const still = await stillSource(piece);
  return { still, reel: null, gif: null, cleanup: () => {} };
}

/** Blossom's own track, once, fitted to the reel. Null falls back to silence. */
async function blossomHangAudio(
  pieces: HangCapturePiece[],
  feeds: MotionFeed[],
  seconds: number,
): Promise<AudioBuffer | null> {
  const index = pieces.findIndex((piece) => piece.work.id === 'blossom-canvas-animated');
  const input = index >= 0 ? feeds[index]?.reel?.input : undefined;
  if (!input) return null;
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) return null;
    const sink = new AudioBufferSink(track);
    const parts: AudioBuffer[] = [];
    for await (const wrapped of sink.buffers()) {
      if (wrapped?.buffer?.length) parts.push(wrapped.buffer);
    }
    const decoded = joinStereo(parts);
    if (!decoded) return null;
    return stereoSpan(decoded, seconds);
  } catch {
    return null;
  }
}

async function captureHangVideo(opts: {
  wallColor: string;
  frameTone?: FrameTone;
  pale?: boolean;
  hang: number;
  step: 0 | 1 | 2;
  pieces: HangCapturePiece[];
  filename: string;
  wallPaper?: CanvasImageSource | null;
  matDepth?: 0 | 1 | 2;
  matColor?: string | null;
  matNone?: boolean;
  light?: HangLight;
  wallEl?: HTMLElement | null;
  /** Rows in the hang. Above 1, the export keeps the stack's own proportion. */
  rows?: number;
  /** How the picture sits in the opening. 1 fills it; above 1 crops; below 1 shows more mat. */
  fit?: number;
  onProgress?: (progress: HangEncodeProgress) => void;
}): Promise<HangFile> {
  const { wallColor, hang, step, pieces, wallPaper, matDepth, matColor, wallEl } = opts;
  const rows = opts.rows && opts.rows > 1 ? opts.rows : 1;
  const fit = opts.fit && opts.fit > 0 ? opts.fit : 1;
  const frameTone = resolveFrameTone(opts.frameTone, opts.pale);
  const audioQ = new Quality({ bitrate: 192_000, bitrateMode: 'constant' });
  if (!(await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 44100, quality: audioQ }))) {
    throw new Error('This browser cannot encode AAC audio required by X.');
  }

  const draft =
    rows > 1
      ? stackedLayout(wallEl, rows, { long: MAX_VIDEO_EDGE, pixels: Infinity })
      : presentExport(
          (wallEl && measureFromWall(wallEl, MAX_VIDEO_EDGE, MAX_VIDEO_EDGE)) ||
            computeLayout(pieces, hang, step, MAX_VIDEO_EDGE, MAX_VIDEO_EDGE, matDepth),
        );
  const size = await ensureEncodeSize(draft.canvasW, draft.canvasH, rows);
  const layout =
    size.w === draft.canvasW && size.h === draft.canvasH
      ? draft
      : scaleLayout(draft, size.w / draft.canvasW);
  const canvas = document.createElement('canvas');
  canvas.width = layout.canvasW;
  canvas.height = layout.canvasH;
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: false });
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const feeds = await Promise.all(pieces.map((p) => motionFeedFor(p)));
  const unread = pieces.find((p, i) => {
    const moving = p.media instanceof HTMLVideoElement || isVideoWork(p.work);
    return moving && !feeds[i].reel;
  });
  const missing = pieces.find((p, i) => {
    const feed = feeds[i];
    return !feed.reel && !feed.gif && !feed.still;
  });
  if (unread || missing) {
    feeds.forEach((f) => f.cleanup());
    const work = (unread ?? missing)!.work;
    throw new Error(
      unread
        ? `Could not record “${work.title}”. The film could not be read for this hang.`
        : `Could not capture “${work.title}” for this hang.`,
    );
  }

  const durs = feeds.map((f) => f.reel?.duration || f.gif?.duration || 0);
  const declared = pieces.map((p, i) => {
    const feed = feeds[i];
    if (!feed.reel && !feed.gif) return 0;
    if (p.work.nativeFps && p.work.nativeFps > 0) return snapFps(p.work.nativeFps);
    if (feed.gif?.fps) return feed.gif.fps;
    return feed.reel?.fps || 24;
  });
  const movingRates = declared.filter((n) => n > 0);
  const uniqueRates = [...new Set(movingRates)];
  const fps = uniqueRates.length === 1 ? uniqueRates[0] : uniqueRates[0] || 24;
  const freeze = feeds.map((f, i) => {
    if (!f.reel) return false;
    const rate = declared[i] || fps;
    if (uniqueRates.length <= 1) return false;
    const first = feeds.findIndex((x) => x.reel);
    return i !== first && rate !== fps;
  });
  const measured = hangSeconds(durs);
  const seconds = cutSeconds(
    pieces.map((p, i) => (feeds[i].reel || feeds[i].gif ? p.work.nativeSeconds : undefined)),
    measured,
  );
  const frameCount = Math.max(1, Math.round(seconds * fps));
  const duration = frameCount / fps;
  const bitrate =
    seconds > 24 ? Math.min(4_000_000, size.bitrate) : seconds > 10 ? 5_000_000 : size.bitrate;
  const keyEvery = seconds > 10 ? 2 : 1;

  const target = new BufferTarget();
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target,
  });

  const videoSource = new CanvasSource(canvas, {
    codec: 'avc',
    quality: new Quality({ bitrate, bitrateMode: 'constant' }),
    bitrateMode: 'constant',
    latencyMode: 'quality',
    keyFrameInterval: keyEvery,
    contentHint: 'detail',
  });
  const audioSource = new AudioBufferSource({
    codec: 'aac',
    quality: audioQ,
  });
  output.addVideoTrack(videoSource, { frameRate: fps });
  output.addAudioTrack(audioSource);
  output.setMetadataTags({
    title: 'nikxart hang',
    artist: 'nikxart',
  });

  let audio = silentStereo(duration);
  const voiced = await blossomHangAudio(pieces, feeds, duration);
  if (voiced) {
    const voicedOk = await canEncodeAudio('aac', {
      numberOfChannels: 2,
      sampleRate: voiced.sampleRate,
      quality: audioQ,
    });
    if (voicedOk) audio = voiced;
  }

  try {
    await output.start();
    await audioSource.add(audio);

    const readers = feeds.map((f, idx) => {
      if (!f.reel || freeze[idx]) return null;
      return f.reel.sink
        .canvasesAtTimestamps(loopedTimestamps(f.reel.duration, frameCount, fps))
        [Symbol.asyncIterator]();
    });

    const grain = await loadGrain();
    paintHang(
      ctx,
      layout,
      pieces,
      feeds.map((f) => f.still),
      wallColor,
      frameTone,
      wallPaper,
      fit,
      matColor,
      opts.light ?? 'gallery',
      Boolean(opts.matNone),
      grain,
    );
    const plate = document.createElement('canvas');
    plate.width = canvas.width;
    plate.height = canvas.height;
    const plateCtx = plate.getContext('2d');
    if (!plateCtx) throw new Error('Canvas unavailable');
    plateCtx.drawImage(canvas, 0, 0);

    opts.onProgress?.({ fps, frame: 0, frameCount });
    for (let i = 0; i < frameCount; i++) {
      const t = i / fps;
      const sources = await Promise.all(
        feeds.map(async (f, idx) => {
          if (f.gif) return gifBitmapAt(f.gif, t);
          const reader = readers[idx];
          if (!reader) return f.still;
          const next = await reader.next();
          return (next.value?.canvas as Source | undefined) ?? f.still;
        }),
      );
      ctx.drawImage(plate, 0, 0);
      paintOpenings(ctx, layout, pieces, sources, fit);
      const key = i === 0 || i % Math.max(1, fps * keyEvery) === 0;
      await videoSource.add(t, 1 / fps, key ? { keyFrame: true } : undefined);
      opts.onProgress?.({ fps, frame: i + 1, frameCount });
    }

    await output.finalize();
  } catch (err) {
    try {
      await output.cancel();
    } catch {
      /* already failed */
    }
    throw err;
  } finally {
    feeds.forEach((f) => f.cleanup());
  }

  const buffer = target.buffer;
  if (!buffer || !buffer.byteLength) throw new Error('Encode produced an empty file');
  const base = opts.filename.replace(/\.(jpg|jpeg|png|mp4|webm)$/i, '');
  return { blob: new Blob([buffer], { type: 'video/mp4' }), filename: `${base}.mp4` };
}

export async function captureHang(opts: {
  wallColor: string;
  frameTone?: FrameTone;
  pale?: boolean;
  hang: number;
  step: 0 | 1 | 2;
  pieces: HangCapturePiece[];
  filename: string;
  wallPaper?: CanvasImageSource | null;
  matDepth?: 0 | 1 | 2;
  matColor?: string | null;
  matNone?: boolean;
  light?: HangLight;
  wallEl?: HTMLElement | null;
  /** Rows in the hang. Above 1, the export keeps the stack's own proportion. */
  rows?: number;
  /** How the picture sits in the opening. 1 fills it; above 1 crops; below 1 shows more mat. */
  fit?: number;
  onProgress?: (progress: HangEncodeProgress) => void;
}): Promise<HangFile> {
  const { wallColor, hang, step, pieces, filename, wallPaper, matDepth, matColor, wallEl } = opts;
  const rows = opts.rows && opts.rows > 1 ? opts.rows : 1;
  const fit = opts.fit && opts.fit > 0 ? opts.fit : 1;
  const frameTone = resolveFrameTone(opts.frameTone, opts.pale);
  if (!pieces.length) throw new Error('Nothing hung');

  if (hangHasMotion(pieces)) {
    return captureHangVideo(opts);
  }

  const phone = hangSaveIsPhone();
  const edge = phone ? 3072 : MAX_STILL_EDGE;
  let layout =
    rows > 1
      ? stackedLayout(
          wallEl,
          rows,
          phone
            ? { long: 3072, pixels: 8_000_000, minLong: 2048 }
            : { long: MAX_STILL_EDGE, pixels: STILL_PIXELS },
        )
      : presentExport(
          (wallEl && measureFromWall(wallEl, edge, edge)) ||
            computeLayout(pieces, hang, step, edge, edge, matDepth),
        );
  if (rows === 1 && phone) {
    const long = () => Math.max(layout.canvasW, layout.canvasH);
    if (long() > 3072) layout = scaleLayout(layout, 3072 / long());
    layout = fitPixelBudget(layout, 8_000_000);
    if (long() < 2048) {
      const grown = scaleLayout(layout, 2048 / long());
      if (grown.canvasW * grown.canvasH <= 8_000_000 && Math.max(grown.canvasW, grown.canvasH) <= 3072) {
        layout = grown;
      }
    }
    if (layout.canvasW / layout.canvasH > 2) layout = scaleLayout(layout, (layout.canvasH * 2) / layout.canvasW);
  } else if (rows === 1) {
    layout = fitPixelBudget(layout, STILL_PIXELS);
  }
  const canvas = document.createElement('canvas');
  canvas.width = layout.canvasW;
  canvas.height = layout.canvasH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const sources: (Source | null)[] = [];
  for (const piece of pieces) {
    const src = await loadHangStill(piece.work);
    if (!src) throw new Error(`Could not load ${piece.work.title}. Try Save again.`);
    sources.push(src);
  }
  const grain = await loadGrain();
  paintHang(
    ctx,
    layout,
    pieces,
    sources,
    wallColor,
    frameTone,
    wallPaper,
    fit,
    matColor,
    opts.light ?? 'gallery',
    Boolean(opts.matNone),
    grain,
  );

  const blob = await new Promise<Blob>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new Error('This phone could not finish the picture. Try Save again.')),
      25_000,
    );
    canvas.toBlob(
      (b) => {
        window.clearTimeout(timer);
        if (b) resolve(b);
        else reject(new Error('Encode failed'));
      },
      'image/jpeg',
      0.92,
    );
  });
  const stillName = /\.jpe?g$/i.test(filename) ? filename : `${filename.replace(/\.(png|mp4|webm)$/i, '')}.jpg`;
  return { blob, filename: stillName };
}
