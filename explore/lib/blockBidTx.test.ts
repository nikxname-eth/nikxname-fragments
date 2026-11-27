import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeBid, auctionClosed } from './blockAuction';
import { cutSeconds } from './captureHang';
import { bidValueWei, sendAuctionBid } from './blockBidTx';

const LIVE_GET_BIDS =
  '0x0000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000000000000000100000000000000000000000000000000000000000000000000764e2c6f0540000000000000000000000000005bea627e613d123d4c4b8e774d26192dc4a30e1c000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000006ac8e15f0000000000000000000000000000000000000000000000000000000000000000';

const HOLDER = '0x5bea627e613d123d4c4b8e774d26192dc4a30e1c';
const CURRENT = 33300000000000000n;

function withWord(hex: string, index: number, value: bigint) {
  const body = hex.slice(2);
  const word = value.toString(16).padStart(64, '0');
  return `0x${body.slice(0, index * 64)}${word}${body.slice((index + 1) * 64)}`;
}

test('a settled win still names the bidder, and a refund does not', () => {
  const settled = withWord(LIVE_GET_BIDS, 5, 1n);
  const bid = activeBid(settled);
  assert.ok(bid);
  assert.equal(bid.bidder, HOLDER);
  assert.equal(bid.amount, CURRENT);
  assert.equal(activeBid(withWord(LIVE_GET_BIDS, 6, 1n)), null);
});

test('a shared master length wins over a browser duration that is a frame off', () => {
  assert.equal(cutSeconds([6, 6, 6], 6.0416), 6);
  assert.equal(cutSeconds([6, undefined, 6], 6.0416), 6.0416);
  assert.equal(cutSeconds([4, 6], 5), 5);
  assert.equal(Math.round(cutSeconds([6, 6, 6], 6.04) * 24), 144);
});

test('the desk closes when the clock finishes, and stays open while time remains', () => {
  const end = '2026-10-11T17:00:00.000Z';
  const at = Date.parse(end);
  assert.equal(auctionClosed(at - 1, end, false), false);
  assert.equal(auctionClosed(at, end, false), true);
  assert.equal(auctionClosed(at - 1, end, true), true);
  assert.equal(auctionClosed(at, null, false), false);
});

test('activeBid reads the live high bidder when the listing feed leaves it blank', () => {
  const bid = activeBid(LIVE_GET_BIDS);
  assert.ok(bid);
  assert.equal(bid.bidder, HOLDER);
  assert.equal(bid.amount, CURRENT);
});

test('a new wallet sends the full amount', () => {
  const next = CURRENT + (CURRENT * 500n) / 10000n + 1n;
  const call = bidValueWei(next, CURRENT, '0xabc0000000000000000000000000000000000001', HOLDER);
  assert.equal(call.increase, false);
  assert.equal(call.value, next);
});

test('the current high bidder sends only the additional ETH with increase set', async () => {
  const total = CURRENT + (CURRENT * 500n) / 10000n;
  let sent: { data?: string; value?: string } | null = null;
  const eth = {
    async request(args: { method: string; params?: unknown[] }) {
      if (args.method === 'eth_chainId') return '0x1';
      if (args.method === 'eth_call') return LIVE_GET_BIDS;
      if (args.method === 'wallet_switchEthereumChain') return null;
      if (args.method === 'eth_sendTransaction') {
        sent = (args.params?.[0] || null) as { data?: string; value?: string } | null;
        return '0xabc';
      }
      throw new Error(args.method);
    },
  };
  const hash = await sendAuctionBid(eth, HOLDER, total, 0n, null);
  assert.equal(hash, '0xabc');
  assert.ok(sent);
  const tx = sent as { data?: string; value?: string };
  assert.equal(tx.value, `0x${(total - CURRENT).toString(16)}`);
  assert.equal(tx.data?.slice(-1), '1');
});
