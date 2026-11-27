import { createPublicClient, encodeFunctionData, getAddress, http, isAddress } from 'viem';
import { normalize } from 'viem/ens';
import { mainnet } from 'viem/chains';

const ZERO = '0x0000000000000000000000000000000000000000';

const erc721Transfer = [
  {
    name: 'safeTransferFrom',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'from', type: 'address' },
      { name: 'to', type: 'address' },
      { name: 'tokenId', type: 'uint256' },
    ],
  },
] as const;

const erc1155Transfer = [
  {
    name: 'safeTransferFrom',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'from', type: 'address' },
      { name: 'to', type: 'address' },
      { name: 'id', type: 'uint256' },
      { name: 'amount', type: 'uint256' },
      { name: 'data', type: 'bytes' },
    ],
  },
] as const;

export type ResolvedRecipient = {
  address: `0x${string}`;
  name: string | null;
};

/** Why a destination cannot receive a studio transfer. Empty when it may. */
export function transferGuard(to: string, tokenContract: string, studio: string): string | null {
  const a = to.toLowerCase();
  if (a === ZERO) return 'That address is empty.';
  if (a === tokenContract.toLowerCase()) return 'That address is the contract, not a collector.';
  if (a === studio.toLowerCase()) return 'That address is the studio wallet.';
  return null;
}

export function tailMatches(address: string, typed: string): boolean {
  const tail = address.slice(-4).toLowerCase();
  return typed.trim().toLowerCase() === tail;
}

const ensClient = () =>
  createPublicClient({
    chain: mainnet,
    transport: http('https://ethereum.publicnode.com'),
  });

/** An address, or an ENS name. ENS is read on Ethereum even when the token is on Base. */
export async function resolveRecipient(raw: string): Promise<ResolvedRecipient | null> {
  const t = raw.trim();
  if (!t) return null;
  const client = ensClient();
  if (!t.startsWith('0x') && t.includes('.')) {
    const found = await client.getEnsAddress({ name: normalize(t) });
    if (!found || found.toLowerCase() === ZERO) return null;
    return { address: getAddress(found), name: normalize(t) };
  }
  if (!isAddress(t, { strict: false })) return null;
  const address = getAddress(t);
  if (address.toLowerCase() === ZERO) return null;
  let name: string | null = null;
  try {
    name = await client.getEnsName({ address });
  } catch {
    name = null;
  }
  return { address, name };
}

export function transferCalldata(opts: {
  standard: 'erc721' | 'erc1155';
  from: `0x${string}`;
  to: `0x${string}`;
  tokenId: bigint;
  quantity: bigint;
}): `0x${string}` {
  if (opts.standard === 'erc1155') {
    return encodeFunctionData({
      abi: erc1155Transfer,
      functionName: 'safeTransferFrom',
      args: [opts.from, opts.to, opts.tokenId, opts.quantity, '0x'],
    });
  }
  return encodeFunctionData({
    abi: erc721Transfer,
    functionName: 'safeTransferFrom',
    args: [opts.from, opts.to, opts.tokenId],
  });
}
