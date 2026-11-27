/** A sale the Garden can show before Alchemy and Raster have indexed the transfer. */

export const SOON_PREFIX = 'garden:soon:';
export const SOON_MS = 6 * 60 * 60 * 1000;
export const GARDEN_HOLD_PREFIX = 'garden:hold:';

const TRANSFER_721 = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const TRANSFER_1155 = '0xc3d58168c5ae7397731d063d5bbf3d657854427343f4c083240f7aacaa2d0f62';

export type SoonHold = {
  seriesId: string;
  collection: string;
  contract: string;
  chain: string;
  tokenId: string;
  name: string;
  at: number;
};

export type TransferLog = {
  address: string;
  topics: string[];
  data?: string;
};

export function soonKey(wallet: string): string {
  return SOON_PREFIX + wallet.toLowerCase();
}

export function freshSoon(list: SoonHold[], now = Date.now()): SoonHold[] {
  return list.filter((row) => now - row.at < SOON_MS && now - row.at >= -60_000);
}

export function addSoon(list: SoonHold[], next: SoonHold, now = Date.now()): SoonHold[] {
  const rest = freshSoon(list, now).filter(
    (row) =>
      !(
        row.contract.toLowerCase() === next.contract.toLowerCase() &&
        row.tokenId === next.tokenId
      ),
  );
  return [...rest, next];
}

function topicAddress(topic: string | undefined): string | null {
  if (!topic || topic.length < 42) return null;
  return `0x${topic.slice(-40).toLowerCase()}`;
}

/** The wallet that received this token in the sale receipt. */
export function holderOfTransfer(
  logs: TransferLog[],
  contract: string,
  tokenId: string,
): string | null {
  const want = contract.toLowerCase();
  let id: bigint;
  try {
    id = BigInt(tokenId);
  } catch {
    return null;
  }
  for (const log of logs) {
    if (log.address.toLowerCase() !== want) continue;
    const topic0 = (log.topics[0] || '').toLowerCase();
    if (topic0 === TRANSFER_721 && log.topics.length >= 4) {
      try {
        if (BigInt(log.topics[3]) !== id) continue;
      } catch {
        continue;
      }
      return topicAddress(log.topics[2]);
    }
    if (topic0 === TRANSFER_1155 && log.topics.length >= 4 && log.data) {
      const body = log.data.startsWith('0x') ? log.data.slice(2) : log.data;
      if (body.length < 64) continue;
      try {
        if (BigInt(`0x${body.slice(0, 64)}`) !== id) continue;
      } catch {
        continue;
      }
      return topicAddress(log.topics[3]);
    }
  }
  return null;
}
