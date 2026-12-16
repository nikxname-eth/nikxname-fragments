import type { ExploreWork } from '../config/catalog';
import { findNikxContract } from './contracts';
import { exploreCatalogue } from './gardenWorks';

// PRIVATE TEST GATE: for the public launch, make isPrintRoomWallet return true (or delete this check). This is the only place to change.
export const PRINT_ROOM_ALLOWLIST = ['0x81c306bcdc036f334ef4fb8f85a8e6be730a0763'];

export function isPrintRoomWallet(addr: string | null | undefined): boolean {
  if (!addr) return false;
  const wallet = addr.trim().toLowerCase();
  return PRINT_ROOM_ALLOWLIST.some((allowed) => allowed.toLowerCase() === wallet);
}

const PRINT_SERIES = new Set(['one-of-ones', 'the-void', 'life-impressions', 'for-you']);

function tokenNumber(tokenId: string | number): number | null {
  try {
    const n = BigInt(tokenId);
    if (n < 0n || n > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    return Number(n);
  } catch {
    return null;
  }
}

function findPrintWork(contract: string, tokenId: string | number): ExploreWork | undefined {
  const addr = contract.trim().toLowerCase();
  const n = tokenNumber(tokenId);
  if (!addr || n == null) return undefined;
  return exploreCatalogue().find((work) => {
    if ((work.contractAddress || '').toLowerCase() !== addr) return false;
    if (work.tokenId === n) return true;
    return Array.isArray(work.tokenIds) && work.tokenIds.includes(n);
  });
}

/** A still 1/1 from the site catalogue. The request body is not the source. */
export function isPrintEligible(contract: string, tokenId: string | number): boolean {
  const col = findNikxContract(contract);
  if (!col || !PRINT_SERIES.has(col.seriesId)) return false;
  const n = tokenNumber(tokenId);
  if (n == null) return false;
  if (col.seriesId === 'life-impressions' && (n < 1 || n > 55)) return false;
  if (col.seriesId === 'for-you' && n !== 13) return false;
  const work = findPrintWork(col.address, n);
  return work?.mediaType === 'image';
}

export function printWorkTitle(contract: string, tokenId: string | number): string {
  return findPrintWork(contract, tokenId)?.title?.trim() || '';
}

export const PRINT_MESSAGE_PREFIX = 'Nikxname print request';

export function buildPrintMessage(
  address: string,
  contract: string,
  tokenId: string | number,
  issuedAt: string,
  nonce: string,
): string {
  return `${PRINT_MESSAGE_PREFIX}\n${address.toLowerCase()}\n${contract.toLowerCase()}:${tokenId}\n${issuedAt}\n${nonce}`;
}

export function cleanNote(note: unknown): string | null {
  if (note == null) return '';
  if (typeof note !== 'string') return null;
  const text = note.trim();
  if (text.length > 1000) return null;
  return text;
}

export function cleanContact(
  type: unknown,
  contact: unknown,
): { contactType: 'email' | 'x'; contact: string } | null {
  if (type !== 'email' && type !== 'x') return null;
  if (typeof contact !== 'string') return null;
  const raw = contact.trim();
  if (type === 'email') {
    if (raw.length < 3 || raw.length >= 254) return null;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) return null;
    return { contactType: 'email', contact: raw };
  }
  const handle = raw.startsWith('@') ? raw.slice(1) : raw;
  if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) return null;
  return { contactType: 'x', contact: handle };
}

export function shortWallet(address: string): string {
  const wallet = address.trim().toLowerCase();
  if (!/^0x[a-f0-9]{40}$/.test(wallet)) return wallet;
  return `${wallet.slice(0, 6)}…${wallet.slice(-4)}`;
}
