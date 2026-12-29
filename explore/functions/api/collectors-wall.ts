/**
 * GET /api/collectors-wall
 * Holders of Nikxname work, read from OpenSea and served from the last full snapshot.
 * The studio wallet stays on the wall. It is the center holding.
 */

import type { Kv } from '../../lib/marketKv';
import { NIKX_CONTRACTS } from '../../lib/contracts';
import { seedAtelierRows } from '../../lib/collectors';
import afbJson from '../../data/collections/a-familiar-burn.json';
import voidJson from '../../data/collections/the-void.json';
import lifeJson from '../../data/collections/life-impressions.json';
import forYouJson from '../../data/collections/for-you.json';
import forHerJson from '../../data/collections/for-her.json';
import oneJson from '../../data/collections/one-of-ones.json';
import sideJson from '../../data/collections/side-notes.json';

const STUDIO = '0x81c306bcdc036f334ef4fb8f85a8e6be730a0763';
const SNAPSHOT_KEY = 'collectors:os:snapshot:v1';
const PROGRESS_KEY = 'collectors:os:progress:v1';
const IDS_KEY = 'collectors:os:ids:v1';
const HOUR_MS = 60 * 60 * 1000;
const IDS_TTL = 24 * 60 * 60;
const CALL_BUDGET = 40;
const CALL_WIDTH = 4;
const CALL_TIMEOUT_MS = 8000;
const ORIGIN = 'https://explore.nikxart.xyz';

const DEAD = new Set([
  '0x0000000000000000000000000000000000000000',
  '0x000000000000000000000000000000000000dead',
]);

type Env = { GARDEN_EGG?: Kv; OPENSEA_API_KEY?: string };

type ContractPlan = {
  address: string;
  chain: 'ethereum' | 'base';
  standard: 'erc721' | 'erc1155';
  series: string;
  diag: string;
  ownName: boolean;
};

const CONTRACTS: ContractPlan[] = NIKX_CONTRACTS.map((contract) => ({
  address: contract.address.toLowerCase(),
  chain: contract.chain,
  standard: contract.standard,
  series: contract.seriesId === 'one-of-ones' ? '' : contract.label,
  diag: contract.seriesId === 'one-of-ones' ? '1/1s' : contract.label,
  ownName: contract.seriesId === 'one-of-ones',
}));

type Listed = { id: string; name: string; image: string };
type Owner = { address: string; quantity: number };
type Owned = { name: string; image: string; owners: Owner[]; done: boolean; next?: string };

type Progress = {
  startedAt: number;
  httpStatus: number | null;
  errorName: string | null;
  attempted: boolean;
  batchSize: number;
  finishedEmpty: boolean;
  idsSaved: boolean;
  busyUntil?: number;
  listed: Record<string, { done: boolean; next: string | null; tokens: Listed[] }>;
  owned: Record<string, Owned>;
};

type Work = { title: string; image: string; series: string };
type Collector = {
  address: string;
  name: string;
  title: string;
  studio: boolean;
  count: number;
  href: string;
  works: Work[];
};

type Snapshot = {
  savedAt: number;
  httpStatus: number | null;
  attempted: boolean;
  errorName: string | null;
  tokensByContract: Record<string, number>;
  rawCount: number;
  mappedCount: number;
  collectors: Collector[];
};

type SourceDiag = {
  configured: boolean;
  attempted: boolean;
  httpStatus: number | null;
  rawCount: number;
  mappedCount: number;
  errorName: string | null;
  snapshotPresent: boolean;
  snapshotAgeSeconds: number | null;
};

type OpenSeaDiag = SourceDiag & {
  tokensByContract: Record<string, number>;
  refreshInProgress: boolean;
};

const SEED_NAMES = new Map(seedAtelierRows().map((row) => [row.address.toLowerCase(), row.name.trim()]));

const SAVED: Record<string, { name: string; title?: string }> = {
  '0x81c306bcdc036f334ef4fb8f85a8e6be730a0763': { name: 'Nikxname', title: 'Artist' },
  '0xc58adc6945966c04c74efc5a045fec55a03685bf': { name: 'Block' },
  '0x3d85e3b4bb7cfc6225110e3a9c2c35a5b7e97810': { name: 'TheMrsLv' },
  '0xcc3bcddc1bf219a88e28c2f400f4a30a466f42c7': { name: 'SirMavv', title: 'Senior Art Curator' },
  '0x38f55f77ce4087e1c3fbf4873fec69f2a2c2037e': { name: 'Yen' },
  '0x6e63a4caeccb4f341ee9c9175c9cc554bdb6d10b': { name: 'WGMeets' },
  '0x41597a1f7b3dada71eaa9e709e74629e6d755548': { name: 'cc' },
  '0xe81ccab76718ac222c8c9f2d19197c9d39e9fca5': { name: 'musicalnetta' },
  '0x523ede1d0f07c13951466404487d5ff19ea4ddbb': { name: 'david Loh' },
  '0xcc6c1d21e8474b3578e69eb036c712ab08ffdfbb': { name: 'bsy' },
  '0x61ca4026467215c4110d7a1b2a4c34324bda5374': { name: 'Carity' },
  '0x3e070155c3099e557847154c9637ade3510cbda0': { name: 'douglxss' },
  '0xf8fbf33868c374d8ad5277189bf1c86daa2913fe': { name: 'Goppie' },
  '0xe0df49b36e44cda5679b3f65916467639c434d0d': { name: 'MONAS' },
  '0x830cc132dd66f6491ceaa20206f398247143d9cf': { name: 'thefunnyguys' },
  '0xd5df3f5022572f461459fc62dbbfaa54191fc551': { name: 'Vik' },
};

const SERIES_RANK = [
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

const HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'public, max-age=60',
  'Access-Control-Allow-Origin': '*',
};

type StillFile = { contract?: string; tokens?: { tokenId?: number; image?: string }[] };

const STILLS = new Map<string, string>();
for (const file of [afbJson, voidJson, lifeJson, forYouJson, forHerJson, oneJson, sideJson] as StillFile[]) {
  const contract = (file.contract || '').toLowerCase();
  for (const token of file.tokens || []) {
    const image = siteImage(token.image);
    if (contract && token.tokenId != null && image) STILLS.set(`${contract}:${token.tokenId}`, image);
  }
}

function siteImage(value: unknown): string {
  if (typeof value !== 'string') return '';
  const url = value.trim();
  if (url.startsWith('/')) return httpsImage(`${ORIGIN}${url}`);
  return httpsImage(url);
}

function httpsImage(value: unknown): string {
  if (typeof value !== 'string') return '';
  const url = value.trim();
  if (!url.startsWith('https://') || url.startsWith('https://ipfs.io') || url.includes('/ipfs/')) return '';
  if (/\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(url)) return '';
  return url;
}

function short(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

function tokenKey(chain: string, contract: string, id: string): string {
  return `${chain}:${contract}:${id}`;
}

function emptyDiag(configured = false): SourceDiag {
  return {
    configured,
    attempted: false,
    httpStatus: null,
    rawCount: 0,
    mappedCount: 0,
    errorName: null,
    snapshotPresent: false,
    snapshotAgeSeconds: null,
  };
}

function emptyProgress(): Progress {
  const listed: Progress['listed'] = {};
  for (const contract of CONTRACTS) {
    listed[contract.address] = { done: false, next: null, tokens: [] };
  }
  return {
    startedAt: Date.now(),
    httpStatus: null,
    errorName: null,
    attempted: false,
    batchSize: 30,
    finishedEmpty: false,
    idsSaved: false,
    listed,
    owned: {},
  };
}

function json(data: unknown, cacheControl?: string) {
  const headers = cacheControl ? { ...HEADERS, 'Cache-Control': cacheControl } : HEADERS;
  return new Response(JSON.stringify(data), { status: 200, headers });
}

function hiddenName(name: string): boolean {
  return /unreveal/i.test(name) || /the ladies/i.test(name);
}

type Kept = { name: string; title: string };

async function keptNames(kv: Kv | undefined, addresses: string[]) {
  const garden = new Map<string, string>();
  const book = new Map<string, Kept>();
  if (!kv) return { garden, book };
  try {
    const raw = await kv.get('atelier:collectors:v1');
    const parsed = raw ? (JSON.parse(raw) as { rows?: { address?: string; name?: string; title?: string }[] }) : null;
    for (const row of parsed?.rows || []) {
      const address = row.address?.toLowerCase();
      if (!address) continue;
      book.set(address, { name: (row.name || '').trim(), title: (row.title || '').trim() });
    }
  } catch {
    /* the book is optional */
  }
  await Promise.all(
    addresses.map(async (address) => {
      try {
        const name = (await kv.get(`garden:name:${address}`))?.trim();
        if (name) garden.set(address, name);
      } catch {
        /* a missing name stays on the saved list */
      }
    }),
  );
  return { garden, book };
}

function chosenName(address: string, garden: Map<string, string>, book: Map<string, Kept>): string {
  const signed = garden.get(address);
  if (signed) return signed;
  const kept = book.get(address)?.name;
  if (kept && kept !== 'Collector' && kept !== SEED_NAMES.get(address)) return kept;
  return SAVED[address]?.name || short(address);
}

function chosenTitle(address: string, book: Map<string, Kept>, onlySide: boolean): string {
  const kept = book.get(address)?.title;
  if (kept && kept !== 'Collector') return kept;
  if (SAVED[address]?.title) return SAVED[address].title || '';
  if (address === STUDIO) return 'Artist';
  if (onlySide) return '';
  return 'Collector';
}

function seriesRank(series: string): number {
  const key = series.toLowerCase();
  const index = SERIES_RANK.findIndex((name) => key.includes(name));
  return index === -1 ? SERIES_RANK.length : index;
}

function tokensByContract(progress: Progress): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const contract of CONTRACTS) {
    counts[contract.diag] = progress.listed[contract.address]?.tokens.length || 0;
  }
  return counts;
}

function rawCount(progress: Progress): number {
  return Object.values(progress.owned).filter((row) => row.done).length;
}

export function assemble(progress: Progress, garden: Map<string, string>, book: Map<string, Kept>): Collector[] {
  const held = new Map<string, { count: number; series: Set<string>; works: Map<string, Work> }>();
  for (const contract of CONTRACTS) {
    for (const listed of progress.listed[contract.address]?.tokens || []) {
      const owned = progress.owned[tokenKey(contract.chain, contract.address, listed.id)];
      if (!owned?.done) continue;
      const title = owned.name || listed.name;
      if (!title || hiddenName(title)) continue;
      const series = contract.ownName ? title : contract.series;
      const image = httpsImage(owned.image) || httpsImage(listed.image) || STILLS.get(`${contract.address}:${listed.id}`) || '';
      for (const owner of owned.owners) {
        const address = owner.address.toLowerCase();
        if (!/^0x[a-f0-9]{40}$/.test(address) || DEAD.has(address) || owner.quantity <= 0) continue;
        const row = held.get(address) || { count: 0, series: new Set<string>(), works: new Map<string, Work>() };
        row.count += owner.quantity;
        row.series.add(series);
        if (image) {
          const key = `${series}\n${title}`;
          if (!row.works.has(key)) row.works.set(key, { title, image, series });
        }
        held.set(address, row);
      }
    }
  }
  return [...held.entries()]
    .map(([address, row]) => {
      const works = [...row.works.values()].sort(
        (a, b) => seriesRank(a.series) - seriesRank(b.series) || a.title.localeCompare(b.title),
      );
      const onlySide = works.length > 0 && [...row.series].every((series) => series === 'Side Notes');
      return {
        address,
        name: chosenName(address, garden, book),
        title: chosenTitle(address, book, onlySide),
        studio: address === STUDIO,
        count: row.count,
        href: `https://etherscan.io/address/${address}`,
        works,
      };
    })
    .filter((row) => row.works.length > 0 && row.name.length > 0)
    .sort((a, b) => Number(b.studio) - Number(a.studio) || b.works.length - a.works.length || b.count - a.count || a.name.localeCompare(b.name));
}

type CallOutcome =
  | { ok: true; status: number; body: unknown }
  | { ok: false; status: number | null; errorName: string; pause: boolean };

async function callOpenSea(url: string, key: string, init?: RequestInit): Promise<CallOutcome> {
  try {
    const res = await fetch(url, {
      ...init,
      headers: {
        accept: 'application/json',
        'x-api-key': key,
        ...(init?.headers || {}),
      },
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    });
    if (res.status === 429 || res.status >= 500) {
      return { ok: false, status: res.status, errorName: 'HttpError', pause: true };
    }
    if (!res.ok) return { ok: false, status: res.status, errorName: 'HttpError', pause: res.status === 401 || res.status === 403 };
    return { ok: true, status: res.status, body: await res.json() };
  } catch (err) {
    const name = err instanceof Error ? err.name : 'Error';
    return {
      ok: false,
      status: null,
      errorName: name === 'TimeoutError' || name === 'AbortError' ? 'TimeoutError' : name,
      pause: true,
    };
  }
}

function readImage(nft: { display_image_url?: unknown; image_url?: unknown }): string {
  return httpsImage(nft.display_image_url) || httpsImage(nft.image_url);
}

function readOwners(value: unknown): Owner[] {
  if (!Array.isArray(value)) return [];
  const owners: Owner[] = [];
  for (const row of value) {
    if (!row || typeof row !== 'object') continue;
    const record = row as { address?: unknown; quantity?: unknown; quantity_string?: unknown; owner?: { address?: unknown } };
    const nested = record.owner && typeof record.owner.address === 'string' ? record.owner.address : '';
    const address = (typeof record.address === 'string' ? record.address : nested).toLowerCase();
    const quantity = typeof record.quantity === 'number' && Number.isFinite(record.quantity)
      ? record.quantity
      : Number(record.quantity_string);
    if (!address || !Number.isFinite(quantity) || quantity <= 0) continue;
    owners.push({ address, quantity });
  }
  return owners;
}

function mergeOwners(current: Owner[], extra: Owner[]): Owner[] {
  const map = new Map(current.map((owner) => [owner.address, owner.quantity]));
  for (const owner of extra) map.set(owner.address, owner.quantity);
  return [...map.entries()].map(([address, quantity]) => ({ address, quantity }));
}

type Job = {
  kind: 'list' | 'batch' | 'owners';
  run: () => Promise<CallOutcome>;
  apply: (body: unknown, progress: Progress) => 'ok' | 'shrink';
  abandon: (progress: Progress) => void;
};

function contractOf(value: unknown, fallback: string): string {
  if (typeof value === 'string') return value.toLowerCase();
  if (value && typeof value === 'object' && typeof (value as { address?: unknown }).address === 'string') {
    return (value as { address: string }).address.toLowerCase();
  }
  return fallback;
}

function listJob(contract: ContractPlan, cursor: string | null, key: string): Job {
  const url = new URL(`https://api.opensea.io/api/v2/chain/${contract.chain}/contract/${contract.address}/nfts`);
  url.searchParams.set('limit', '200');
  if (cursor) url.searchParams.set('next', cursor);
  return {
    kind: 'list',
    run: () => callOpenSea(url.toString(), key),
    abandon(progress) {
      const slot = progress.listed[contract.address];
      slot.done = true;
      slot.next = null;
    },
    apply(body, progress) {
      const data = body as { nfts?: { identifier?: unknown; name?: unknown; display_image_url?: unknown; image_url?: unknown }[]; next?: unknown };
      const slot = progress.listed[contract.address];
      const seen = new Set(slot.tokens.map((token) => token.id));
      for (const nft of data.nfts || []) {
        const id = nft.identifier == null ? '' : String(nft.identifier);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        slot.tokens.push({
          id,
          name: typeof nft.name === 'string' ? nft.name : '',
          image: readImage(nft),
        });
      }
      slot.next = typeof data.next === 'string' && data.next ? data.next : null;
      slot.done = !slot.next;
      return 'ok';
    },
  };
}

function batchJob(contract: ContractPlan, ids: string[], key: string): Job {
  return {
    kind: 'batch',
    run: () => callOpenSea('https://api.opensea.io/api/v2/nfts/batch', key, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        identifiers: ids.map((id) => ({ chain: contract.chain, contract_address: contract.address, token_id: id })),
      }),
    }),
    abandon(progress) {
      for (const id of ids) {
        const ownedKey = tokenKey(contract.chain, contract.address, id);
        if (progress.owned[ownedKey]?.done) continue;
        progress.owned[ownedKey] = { name: '', image: '', owners: [], done: true };
      }
    },
    apply(body, progress) {
      const data = body as { nfts?: { identifier?: unknown; contract?: unknown; name?: unknown; display_image_url?: unknown; image_url?: unknown; owners?: unknown }[] };
      const found = new Set<string>();
      for (const nft of data.nfts || []) {
        const id = nft.identifier == null ? '' : String(nft.identifier);
        const nftContract = contractOf(nft.contract, contract.address);
        if (!id || nftContract !== contract.address) continue;
        found.add(id);
        const listed = progress.listed[contract.address].tokens.find((token) => token.id === id);
        progress.owned[tokenKey(contract.chain, contract.address, id)] = {
          name: typeof nft.name === 'string' && nft.name ? nft.name : listed?.name || '',
          image: readImage(nft) || listed?.image || '',
          owners: readOwners(nft.owners),
          done: true,
        };
      }
      if (found.size < ids.length && progress.batchSize > 10 && found.size === 0) return 'shrink';
      for (const id of ids) {
        if (found.has(id)) continue;
        progress.owned[tokenKey(contract.chain, contract.address, id)] = { name: '', image: '', owners: [], done: true };
      }
      return 'ok';
    },
  };
}

function ownersJob(contract: ContractPlan, listed: Listed, cursor: string | undefined, key: string): Job {
  const url = new URL(`https://api.opensea.io/api/v2/chain/${contract.chain}/contract/${contract.address}/nfts/${listed.id}/owners`);
  url.searchParams.set('limit', '100');
  if (cursor) url.searchParams.set('next', cursor);
  const ownedKey = tokenKey(contract.chain, contract.address, listed.id);
  return {
    kind: 'owners',
    run: () => callOpenSea(url.toString(), key),
    abandon(progress) {
      const prev = progress.owned[ownedKey];
      progress.owned[ownedKey] = {
        name: listed.name,
        image: listed.image,
        owners: prev?.owners || [],
        done: true,
      };
    },
    apply(body, progress) {
      const data = body as { owners?: unknown; next?: unknown };
      const prev = progress.owned[ownedKey];
      const next = typeof data.next === 'string' && data.next ? data.next : undefined;
      progress.owned[ownedKey] = {
        name: listed.name,
        image: listed.image,
        owners: mergeOwners(prev?.owners || [], readOwners(data.owners)),
        done: !next,
        next,
      };
      return 'ok';
    },
  };
}

function nextJobs(progress: Progress, key: string, room: number): Job[] {
  const jobs: Job[] = [];
  for (const contract of CONTRACTS) {
    const slot = progress.listed[contract.address];
    if (slot?.done) continue;
    jobs.push(listJob(contract, slot?.next || null, key));
    if (jobs.length >= Math.min(CALL_WIDTH, room)) return jobs;
  }
  if (jobs.length) return jobs;
  for (const contract of CONTRACTS) {
    if (contract.standard !== 'erc721') continue;
    const ids = (progress.listed[contract.address]?.tokens || [])
      .map((token) => token.id)
      .filter((id) => !progress.owned[tokenKey(contract.chain, contract.address, id)]?.done);
    for (let index = 0; index < ids.length && jobs.length < Math.min(CALL_WIDTH, room); index += progress.batchSize) {
      jobs.push(batchJob(contract, ids.slice(index, index + progress.batchSize), key));
    }
    if (jobs.length >= Math.min(CALL_WIDTH, room)) return jobs;
  }
  for (const contract of CONTRACTS) {
    if (contract.standard !== 'erc1155') continue;
    for (const listed of progress.listed[contract.address]?.tokens || []) {
      const owned = progress.owned[tokenKey(contract.chain, contract.address, listed.id)];
      if (owned?.done) continue;
      jobs.push(ownersJob(contract, listed, owned?.next, key));
      if (jobs.length >= Math.min(CALL_WIDTH, room)) return jobs;
    }
  }
  return jobs;
}

function refreshComplete(progress: Progress): boolean {
  return CONTRACTS.every((contract) => {
    const slot = progress.listed[contract.address];
    if (!slot?.done) return false;
    return slot.tokens.every((token) => progress.owned[tokenKey(contract.chain, contract.address, token.id)]?.done);
  });
}

async function readJson<T>(kv: Kv, key: string): Promise<T | null> {
  try {
    const raw = await kv.get(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function loadProgress(kv: Kv): Promise<Progress> {
  const saved = await readJson<Progress>(kv, PROGRESS_KEY);
  if (saved?.startedAt && Date.now() - saved.startedAt < HOUR_MS && saved.listed) return saved;
  const fresh = emptyProgress();
  const cached = await readJson<{ listed?: Progress['listed'] }>(kv, IDS_KEY);
  if (cached?.listed && CONTRACTS.every((contract) => cached.listed?.[contract.address]?.done)) {
    fresh.listed = cached.listed;
    fresh.idsSaved = true;
  }
  return fresh;
}

async function saveIds(kv: Kv, progress: Progress) {
  if (progress.idsSaved || !CONTRACTS.every((contract) => progress.listed[contract.address]?.done)) return;
  await kv.put(IDS_KEY, JSON.stringify({ listed: progress.listed }), { expirationTtl: IDS_TTL });
  progress.idsSaved = true;
}

function mergeProgress(progress: Progress, saved: Progress) {
  if (!saved?.listed || !saved.owned) return;
  for (const contract of CONTRACTS) {
    const slot = progress.listed[contract.address];
    const old = saved.listed[contract.address];
    if (!slot || !old) continue;
    const seen = new Set(slot.tokens.map((token) => token.id));
    for (const token of old.tokens || []) {
      if (!seen.has(token.id)) slot.tokens.push(token);
    }
    if (old.done) {
      slot.done = true;
      slot.next = null;
    }
  }
  for (const [key, row] of Object.entries(saved.owned)) {
    const mine = progress.owned[key];
    if (!mine || (row.done && !mine.done)) progress.owned[key] = row;
  }
  if (saved.batchSize && saved.batchSize < progress.batchSize) progress.batchSize = saved.batchSize;
  if (saved.idsSaved) progress.idsSaved = true;
  if (saved.startedAt && saved.startedAt < progress.startedAt) progress.startedAt = saved.startedAt;
}

async function putProgress(kv: Kv, progress: Progress) {
  const saved = await readJson<Progress>(kv, PROGRESS_KEY);
  if (saved) mergeProgress(progress, saved);
  progress.busyUntil = 0;
  await kv.put(PROGRESS_KEY, JSON.stringify(progress));
}

async function advance(kv: Kv, key: string, progress: Progress): Promise<Progress> {
  if (progress.finishedEmpty) return progress;
  const latest = await readJson<Progress>(kv, PROGRESS_KEY);
  if (latest) mergeProgress(progress, latest);
  progress.busyUntil = 0;
  let calls = 0;
  let pause = false;
  let finished = false;
  try {
    while (calls < CALL_BUDGET && !pause) {
      const jobs = nextJobs(progress, key, CALL_BUDGET - calls);
      if (!jobs.length) break;
      calls += jobs.length;
      progress.attempted = true;
      const results = await Promise.all(jobs.map(async (job) => ({ job, outcome: await job.run() })));
      for (const { job, outcome } of results) {
        if (outcome.status != null) progress.httpStatus = outcome.status;
        if (!outcome.ok) {
          progress.errorName = outcome.errorName;
          if (outcome.status === 404) {
            job.abandon(progress);
            continue;
          }
          if (outcome.status === 400 && job.kind === 'batch' && progress.batchSize > 10) {
            progress.batchSize = Math.max(10, Math.floor(progress.batchSize / 2));
            continue;
          }
          if (outcome.status === 400) {
            job.abandon(progress);
            continue;
          }
          if (outcome.pause) pause = true;
          continue;
        }
        const applied = job.apply(outcome.body, progress);
        if (applied === 'shrink' && progress.batchSize > 10) {
          progress.batchSize = Math.max(10, Math.floor(progress.batchSize / 2));
        }
      }
      await saveIds(kv, progress);
      await putProgress(kv, progress);
      if (pause) return progress;
    }
    if (!refreshComplete(progress)) return progress;
    const owners = new Set<string>();
    for (const row of Object.values(progress.owned)) {
      for (const owner of row.owners) owners.add(owner.address);
    }
    const { garden, book } = await keptNames(kv, [...owners]);
    const collectors = assemble(progress, garden, book);
    if (!collectors.length) {
      progress.finishedEmpty = true;
      progress.errorName = progress.errorName || 'Empty';
      await putProgress(kv, progress);
      return progress;
    }
    const snapshot: Snapshot = {
      savedAt: Date.now(),
      httpStatus: 200,
      attempted: true,
      errorName: null,
      tokensByContract: tokensByContract(progress),
      rawCount: rawCount(progress),
      mappedCount: collectors.length,
      collectors,
    };
    await kv.put(SNAPSHOT_KEY, JSON.stringify(snapshot));
    if (kv.delete) await kv.delete(PROGRESS_KEY);
    else await kv.put(PROGRESS_KEY, '', { expirationTtl: 60 });
    progress.httpStatus = 200;
    progress.errorName = null;
    finished = true;
    return progress;
  } finally {
    if (!finished) {
      const snap = await readJson<Snapshot>(kv, SNAPSHOT_KEY);
      if (!snap?.savedAt || Date.now() - snap.savedAt >= HOUR_MS) await putProgress(kv, progress);
    }
  }
}

function ageSeconds(snapshot: Snapshot | null): number | null {
  if (!snapshot?.savedAt) return null;
  return Math.max(0, Math.round((Date.now() - snapshot.savedAt) / 1000));
}

function bodyOf(snapshot: Snapshot | null) {
  return { ok: true as const, collectors: snapshot?.collectors || [] };
}

export const onRequestGet = async (context: { request: Request; env: Env; waitUntil?: (promise: Promise<unknown>) => void }) => {
  const diagOn = new URL(context.request.url).searchParams.get('diag') === '1';
  const kv = context.env.GARDEN_EGG;
  const apiKey = context.env.OPENSEA_API_KEY;
  const snapshot = kv ? await readJson<Snapshot>(kv, SNAPSHOT_KEY) : null;
  const fresh = snapshot != null && Date.now() - snapshot.savedAt < HOUR_MS;
  let progress: Progress | null = null;
  let refreshInProgress = false;

  if (apiKey && kv && !fresh) {
    progress = await loadProgress(kv);
    refreshInProgress = !progress.finishedEmpty;
    const run = advance(kv, apiKey, progress).catch(() => progress as Progress);
    if (snapshot && context.waitUntil) context.waitUntil(run);
    else progress = await run;
    refreshInProgress = Boolean(progress && !progress.finishedEmpty && !refreshComplete(progress));
  }

  const served = kv ? await readJson<Snapshot>(kv, SNAPSHOT_KEY) : snapshot;
  const current = served || snapshot;
  const payload = bodyOf(current);
  if (!diagOn) {
    const cache = !current || refreshInProgress ? 'no-store' : undefined;
    return json(payload, cache);
  }

  const opensea: OpenSeaDiag = {
    ...emptyDiag(Boolean(apiKey)),
    tokensByContract: progress ? tokensByContract(progress) : current?.tokensByContract || {},
    refreshInProgress,
  };
  opensea.attempted = Boolean(progress?.attempted || current?.attempted);
  opensea.httpStatus = progress ? progress.httpStatus : current?.httpStatus ?? null;
  opensea.rawCount = progress ? rawCount(progress) : current?.rawCount || 0;
  opensea.mappedCount = payload.collectors.length || current?.mappedCount || 0;
  opensea.errorName = progress ? progress.errorName : current?.errorName || null;
  opensea.snapshotPresent = Boolean(current?.savedAt);
  opensea.snapshotAgeSeconds = ageSeconds(current);
  if (progress && refreshComplete(progress) && payload.collectors.length) {
    opensea.httpStatus = 200;
    opensea.errorName = null;
    opensea.refreshInProgress = false;
    opensea.tokensByContract = tokensByContract(progress);
    opensea.rawCount = rawCount(progress);
  }

  const cache = emptyDiag(Boolean(kv));
  cache.attempted = Boolean(kv);
  cache.snapshotPresent = Boolean(current);
  cache.rawCount = current?.collectors.length || 0;
  cache.mappedCount = current?.collectors.length || 0;
  cache.snapshotAgeSeconds = ageSeconds(current);
  return json({ ...payload, diag: { opensea, cache } }, 'no-store');
};
