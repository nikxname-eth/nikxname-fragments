/** Pure auction math for Voices Of Time. Safe to import from Pages Functions. */

export function minNextWei(currentWei: bigint, reserveWei: bigint, bps = 500): bigint {
  if (currentWei <= 0n) return reserveWei;
  let step = (currentWei * BigInt(bps)) / 10000n;
  if (step === 0n) step = 1n;
  return currentWei + step;
}

export function formatEth(wei: bigint): string {
  if (wei <= 0n) return '0';
  const base = 10n ** 18n;
  const whole = wei / base;
  const frac = (wei % base).toString().padStart(18, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole.toString();
}

export function parseEth(input: string): bigint | null {
  const text = input.trim();
  if (!/^\d+(\.\d{1,18})?$/.test(text)) return null;
  const [whole, frac = ''] = text.split('.');
  try {
    return BigInt(whole) * 10n ** 18n + BigInt(frac.padEnd(18, '0'));
  } catch {
    return null;
  }
}

/** True once the clock has finished or the listing has been finalized. */
export function auctionClosed(
  now: number,
  endsAt: string | null | undefined,
  finalized = false,
): boolean {
  if (finalized) return true;
  if (!endsAt) return false;
  const end = Date.parse(endsAt);
  return Number.isFinite(end) && now >= end;
}

export function hexToWei(hex: string | null | undefined): bigint {
  if (!hex || hex === '0x' || hex === '0x00') return 0n;
  try {
    return BigInt(hex);
  } catch {
    return 0n;
  }
}

/** getBids(uint40) for listing 20872 on the Manifold marketplace. */
export const BLOCK_HIGH_BID_CALL =
  '0xe69f57b70000000000000000000000000000000000000000000000000000000000005188';

export type ActiveBid = { bidder: string; amount: bigint };

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

/** Highest bid still standing. Refunded bids are ignored; a settled win still counts. */
export function activeBid(data: string | null | undefined): ActiveBid | null {
  if (!data || !/^0x[0-9a-fA-F]*$/.test(data)) return null;
  const hex = data.slice(2);
  if (hex.length < 128 || hex.length % 64 !== 0) return null;
  const word = (i: number) => BigInt(`0x${hex.slice(i * 64, (i + 1) * 64)}`);
  const length = Number(word(1));
  if (!Number.isSafeInteger(length) || length < 0 || length > 64) return null;
  if (2 + length * 7 > hex.length / 64) return null;
  let best: ActiveBid | null = null;
  for (let i = 0; i < length; i++) {
    const base = 2 + i * 7;
    const amount = word(base);
    const bidder = `0x${hex.slice((base + 1) * 64 + 24, (base + 2) * 64)}`.toLowerCase();
    const refunded = word(base + 4) !== 0n;
    if (refunded || amount <= 0n || bidder === ZERO_ADDRESS) continue;
    if (!best || amount > best.amount) best = { bidder, amount };
  }
  return best;
}
