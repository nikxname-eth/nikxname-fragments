import { createPublicClient, fallback, http, type Chain } from 'viem';
import { base, mainnet } from 'viem/chains';
import { RPC, SEAPORT_1_6 } from './constants';
import { erc1155Abi, erc721Abi, seaportAbi, wethAbi } from './abi';
import type { HexAddr, OrderComponents } from './types';

const RPCS: Record<'ethereum' | 'base', string[]> = {
  ethereum: [RPC.ethereum, 'https://ethereum.publicnode.com', 'https://cloudflare-eth.com'],
  base: [RPC.base, 'https://base.publicnode.com'],
};

export function publicClientFor(chain: 'ethereum' | 'base') {
  const viemChain: Chain = chain === 'base' ? base : mainnet;
  return createPublicClient({
    chain: viemChain,
    transport: fallback(RPCS[chain].map((url) => http(url, { timeout: 8_000 }))),
  });
}

async function ethCall(chain: 'ethereum' | 'base', to: HexAddr, data: string): Promise<string> {
  let last = 'chain_read';
  for (const url of RPCS[chain]) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'eth_call',
          params: [{ to, data }, 'latest'],
        }),
      });
      if (!res.ok) {
        last = `chain_read_${res.status}`;
        continue;
      }
      const body = (await res.json()) as { result?: string; error?: { message?: string } };
      if (body.result && body.result !== '0x') return body.result;
      last = body.error?.message || 'chain_read';
    } catch (err) {
      last = err instanceof Error ? err.message : 'chain_read';
    }
  }
  throw new Error(last);
}

export function chainIdOf(chain: 'ethereum' | 'base'): 1 | 8453 {
  return chain === 'base' ? 8453 : 1;
}

export async function getCounter(chain: 'ethereum' | 'base', offerer: HexAddr): Promise<bigint> {
  const client = publicClientFor(chain);
  return client.readContract({
    address: SEAPORT_1_6,
    abi: seaportAbi,
    functionName: 'getCounter',
    args: [offerer],
  });
}

export async function getOrderStatus(chain: 'ethereum' | 'base', orderHash: HexAddr) {
  const client = publicClientFor(chain);
  const [isValidated, isCancelled, totalFilled, totalSize] = await client.readContract({
    address: SEAPORT_1_6,
    abi: seaportAbi,
    functionName: 'getOrderStatus',
    args: [orderHash],
  });
  return { isValidated, isCancelled, totalFilled, totalSize };
}

export async function onchainOrderHash(chain: 'ethereum' | 'base', c: OrderComponents): Promise<HexAddr> {
  const client = publicClientFor(chain);
  return client.readContract({
    address: SEAPORT_1_6,
    abi: seaportAbi,
    functionName: 'getOrderHash',
    args: [c],
  });
}

export async function ownerOf721(chain: 'ethereum' | 'base', token: HexAddr, tokenId: bigint) {
  const data = `0x6352211e${tokenId.toString(16).padStart(64, '0')}`;
  const result = await ethCall(chain, token, data);
  const addr = `0x${result.replace(/^0x/, '').slice(-40)}`;
  if (!/^0x[0-9a-f]{40}$/i.test(addr)) throw new Error('chain_read');
  return addr as HexAddr;
}

export async function balanceOf1155(
  chain: 'ethereum' | 'base',
  token: HexAddr,
  holder: HexAddr,
  tokenId: bigint,
) {
  const data = `0x00fdd58e${holder.toLowerCase().replace(/^0x/, '').padStart(64, '0')}${tokenId
    .toString(16)
    .padStart(64, '0')}`;
  const result = await ethCall(chain, token, data);
  return BigInt(result);
}

export async function isApprovedForAll(
  chain: 'ethereum' | 'base',
  token: HexAddr,
  owner: HexAddr,
  operator: HexAddr,
  standard: 'erc721' | 'erc1155',
) {
  const client = publicClientFor(chain);
  return client.readContract({
    address: token,
    abi: standard === 'erc1155' ? erc1155Abi : erc721Abi,
    functionName: 'isApprovedForAll',
    args: [owner, operator],
  });
}

export async function wethAllowance(chain: 'ethereum' | 'base', weth: HexAddr, owner: HexAddr, spender: HexAddr) {
  const client = publicClientFor(chain);
  return client.readContract({
    address: weth,
    abi: wethAbi,
    functionName: 'allowance',
    args: [owner, spender],
  });
}

export async function wethBalance(chain: 'ethereum' | 'base', weth: HexAddr, owner: HexAddr) {
  const client = publicClientFor(chain);
  return client.readContract({
    address: weth,
    abi: wethAbi,
    functionName: 'balanceOf',
    args: [owner],
  });
}

export { wethAbi, seaportAbi, erc721Abi, erc1155Abi };
