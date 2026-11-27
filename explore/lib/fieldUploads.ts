import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ExploreWork } from '../config/catalog';

const DB_NAME = 'nx-field-uploads';
const STORE = 'files';
const CAP = 10;
const FULL_EDGE = 2048;
const THUMB_EDGE = 480;
const QUALITY = 0.88;

export const UPLOAD_LIMIT = '10 is the limit. Remove one to add more.';
export const UPLOAD_QUIET = 'Kept on this device only.';
export const UPLOAD_SESSION = 'Kept for this session only.';

type StoredUpload = {
  id: string;
  title: string;
  w: number;
  h: number;
  full: Blob;
  thumb: Blob;
  added: number;
};

type LiveUpload = {
  id: string;
  title: string;
  w: number;
  h: number;
  fullUrl: string;
  thumbUrl: string;
  added: number;
};

const fullBlobs = new Map<string, Blob>();
let persistAsked = false;

export function isUploadWork(work: { id?: string; seriesId?: string } | null | undefined): boolean {
  return Boolean(work && (work.seriesId === 'uploads' || work.id?.startsWith('upload-')));
}

export function uploadFullBlob(id: string): Blob | undefined {
  return fullBlobs.get(id);
}

function rememberUploadBlob(id: string, blob: Blob) {
  fullBlobs.set(id, blob);
}

function forgetUploadBlob(id: string) {
  fullBlobs.delete(id);
}

function persistOnce() {
  if (persistAsked || typeof navigator === 'undefined') return;
  persistAsked = true;
  try {
    const pending = navigator.storage?.persist?.();
    if (pending && typeof pending.catch === 'function') void pending.catch(() => {});
  } catch {
    /* storage persistence is optional */
  }
}

function uploadId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return `upload-${hex}`;
}

function titleFrom(name: string): string {
  const base = name.replace(/\.[^./\\]+$/, '').replace(/\s+/g, ' ').trim();
  const cut = (base || 'Image').slice(0, 40).trim();
  return cut || 'Image';
}

function readError(name: string): string {
  return `Couldn't read ${name}. Try a JPEG or PNG.`;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('idb'));
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      try {
        db.close();
      } catch {
        /* already closed */
      }
      fn();
    };
    try {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => finish(() => resolve(req.result));
      tx.onabort = () => finish(() => reject(tx.error ?? req.error ?? new Error('idb')));
      tx.onerror = () => finish(() => reject(tx.error ?? req.error ?? new Error('idb')));
    } catch (err) {
      finish(() => reject(err));
    }
  });
}

async function readAll(): Promise<StoredUpload[]> {
  const rows = await withStore<StoredUpload[]>('readonly', (store) => store.getAll());
  return (rows || [])
    .filter((row) => row && row.id && row.full && row.thumb)
    .sort((a, b) => a.added - b.added);
}

async function putRow(row: StoredUpload): Promise<void> {
  await withStore('readwrite', (store) => store.put(row));
}

async function deleteRow(id: string): Promise<void> {
  await withStore('readwrite', (store) => store.delete(id));
}

async function clearRows(): Promise<void> {
  await withStore('readwrite', (store) => store.clear());
}

function canvasBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, QUALITY);
  });
}

async function encodeEdge(bitmap: ImageBitmap, edge: number): Promise<Blob> {
  const long = Math.max(bitmap.width, bitmap.height);
  const scale = long > edge ? edge / long : 1;
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.drawImage(bitmap, 0, 0, w, h);
  const webp = await canvasBlob(canvas, 'image/webp');
  if (webp && webp.type === 'image/webp' && webp.size) return webp;
  const jpeg = await canvasBlob(canvas, 'image/jpeg');
  if (!jpeg || !jpeg.size) throw new Error('encode');
  return jpeg;
}

async function processFile(file: File): Promise<StoredUpload> {
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    if (!bitmap.width || !bitmap.height) throw new Error('empty');
    const full = await encodeEdge(bitmap, FULL_EDGE);
    const thumb = await encodeEdge(bitmap, THUMB_EDGE);
    return {
      id: uploadId(),
      title: titleFrom(file.name),
      w: bitmap.width,
      h: bitmap.height,
      full,
      thumb,
      added: Date.now(),
    };
  } finally {
    bitmap?.close();
  }
}

function toLive(row: StoredUpload): LiveUpload {
  rememberUploadBlob(row.id, row.full);
  return {
    id: row.id,
    title: row.title,
    w: row.w,
    h: row.h,
    fullUrl: URL.createObjectURL(row.full),
    thumbUrl: URL.createObjectURL(row.thumb),
    added: row.added,
  };
}

function toWork(item: LiveUpload): ExploreWork {
  return {
    id: item.id,
    seriesId: 'uploads',
    title: item.title,
    kind: 'edition',
    mediaType: 'image',
    coverUrl: item.thumbUrl,
    originCoverUrl: item.thumbUrl,
    mediaUrl: item.fullUrl,
    w: item.w,
    h: item.h,
    sort: item.added,
  };
}

function release(item: LiveUpload) {
  URL.revokeObjectURL(item.fullUrl);
  URL.revokeObjectURL(item.thumbUrl);
  forgetUploadBlob(item.id);
}

export function useDeviceUploads(enabled: boolean) {
  const [items, setItems] = useState<LiveUpload[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [sessionOnly, setSessionOnly] = useState(false);
  const itemsRef = useRef<LiveUpload[]>([]);
  const sessionRef = useRef(false);
  const busy = useRef(false);
  itemsRef.current = items;

  const markSession = useCallback(() => {
    sessionRef.current = true;
    setSessionOnly(true);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let gone = false;
    persistOnce();
    readAll()
      .then((rows) => {
        const live = rows.map(toLive);
        if (gone) {
          live.forEach(release);
          return;
        }
        itemsRef.current = live;
        setItems(live);
      })
      .catch(() => {
        if (!gone) markSession();
      });
    return () => {
      gone = true;
      itemsRef.current.forEach(release);
      itemsRef.current = [];
    };
  }, [enabled, markSession]);

  const add = useCallback(async (list: FileList | File[]) => {
    if (!enabled || busy.current) return;
    const files = Array.from(list);
    if (!files.length) return;
    busy.current = true;
    let next = itemsRef.current.slice();
    let capped = false;
    let failed: string | null = null;
    try {
      for (const file of files) {
        if (next.length >= CAP) {
          capped = true;
          break;
        }
        try {
          const row = await processFile(file);
          if (!sessionRef.current) {
            try {
              await putRow(row);
            } catch {
              markSession();
            }
          }
          const live = toLive(row);
          next = [...next, live];
          itemsRef.current = next;
          setItems(next);
        } catch {
          failed = file.name || 'that file';
        }
      }
      if (capped) setNote(UPLOAD_LIMIT);
      else if (failed) setNote(readError(failed));
      else setNote(null);
    } finally {
      busy.current = false;
    }
  }, [enabled, markSession]);

  const remove = useCallback((id: string) => {
    const item = itemsRef.current.find((row) => row.id === id);
    const next = itemsRef.current.filter((row) => row.id !== id);
    itemsRef.current = next;
    setItems(next);
    if (item) release(item);
    setNote(null);
    if (!sessionRef.current) {
      deleteRow(id).catch(() => markSession());
    }
  }, [markSession]);

  const clear = useCallback(() => {
    const prev = itemsRef.current;
    itemsRef.current = [];
    setItems([]);
    prev.forEach(release);
    setNote(null);
    if (!sessionRef.current) {
      clearRows().catch(() => markSession());
    }
  }, [markSession]);

  const works = useMemo(() => items.map(toWork), [items]);

  return {
    works,
    note,
    quiet: sessionOnly ? UPLOAD_SESSION : UPLOAD_QUIET,
    add,
    remove,
    clear,
  };
}
