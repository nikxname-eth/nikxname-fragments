import { encodeFunctionData } from 'viem';
import { BLOCK_INCREMENT_BPS, BLOCK_MARKETPLACE, BLOCK_ONCHAIN_LISTING } from '../config/on-the-block';
import { BLOCK_HIGH_BID_CALL, activeBid, formatEth, minNextWei, type ActiveBid } from './blockAuction';

const bidAbi = [
  {
    name: 'bid',
    type: 'function',
    stateMutability: 'payable',
    inputs: [
      { name: 'listingId', type: 'uint40' },
      { name: 'increase', type: 'bool' },
    ],
    outputs: [],
  },
] as const;

type Eth = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
};

/** Full bid for a new wallet. Additional ETH only when the same wallet raises. */
export function bidValueWei(totalWei: bigint, currentWei: bigint, wallet: string, bidder: string | null): {
  value: bigint;
  increase: boolean;
} {
  const raising =
    !!bidder && wallet.toLowerCase() === bidder.toLowerCase() && currentWei > 0n;
  if (!raising) return { value: totalWei, increase: false };
  return { value: totalWei - currentWei, increase: true };
}

export async function readHighBid(eth: Eth): Promise<ActiveBid | null> {
  const raw = await eth.request({
    method: 'eth_call',
    params: [{ to: BLOCK_MARKETPLACE, data: BLOCK_HIGH_BID_CALL }, 'latest'],
  });
  return activeBid(typeof raw === 'string' ? raw : null);
}

async function onEthereum(eth: Eth): Promise<void> {
  try {
    await eth.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: '0x1' }],
    });
  } catch (err) {
    const code = (err as { code?: number })?.code;
    if (code === 4001) throw err;
  }
  const chainId = String(await eth.request({ method: 'eth_chainId' }) || '').toLowerCase();
  if (chainId !== '0x1' && chainId !== '0x01') {
    throw new Error('Switch the wallet to Ethereum, then place the bid.');
  }
}

export async function sendAuctionBid(
  eth: Eth,
  from: string,
  totalWei: bigint,
  currentWei: bigint,
  bidder: string | null,
): Promise<string> {
  await onEthereum(eth);
  let chain: ActiveBid | null = null;
  try {
    chain = await readHighBid(eth);
  } catch {
    chain = null;
  }
  const current = chain?.amount ?? currentWei;
  const holder = chain?.bidder ?? (bidder && bidder.startsWith('0x') ? bidder : null);
  if (current > 0n && !holder) {
    throw new Error('The current bid could not be read. Please try again.');
  }
  const min = current > 0n ? minNextWei(current, 0n, BLOCK_INCREMENT_BPS) : 0n;
  if (min > 0n && totalWei < min) {
    throw new Error(`The next bid must be at least ${formatEth(min)} ETH.`);
  }
  const { value, increase } = bidValueWei(totalWei, current, from, holder);
  if (value <= 0n) throw new Error('Raise the bid above the current one.');
  const data = encodeFunctionData({
    abi: bidAbi,
    functionName: 'bid',
    args: [BLOCK_ONCHAIN_LISTING, increase],
  });
  const hash = await eth.request({
    method: 'eth_sendTransaction',
    params: [
      {
        from,
        to: BLOCK_MARKETPLACE,
        data,
        value: `0x${value.toString(16)}`,
      },
    ],
  });
  return String(hash);
}
