import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getAddress } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { ARTIST_MINT_WALLET } from '../collectors';
import { NIKX_CONTRACTS } from '../contracts';
import { buildListing, buildOffer, nowStart } from './build';
import { jsonComponents, parseComponents } from './codec';
import { OPENSEA_CONDUIT_KEY, WETH, ZERO_ADDRESS, ZERO_HASH } from './constants';
import { EIP_712_ORDER_TYPES, recoverOrderOfferer, seaportDomain } from './hash';
import { assertListing, assertOffer, assertOrderTimes, fillBookUpdate } from './validate';

const voidCol = NIKX_CONTRACTS.find((c) => c.seriesId === 'the-void');
assert.ok(voidCol);

function listing() {
  const start = nowStart();
  return buildListing({
    offerer: ARTIST_MINT_WALLET,
    contract: voidCol!.address,
    tokenId: 4n,
    standard: 'erc721',
    quantity: 1n,
    priceWei: 10n ** 16n,
    counter: 0n,
    startTime: start,
    endTime: start + 7n * 24n * 3600n,
  });
}

test('a studio buy-now is a single ETH payment to the studio', () => {
  const now = Math.floor(Date.now() / 1000);
  const order = listing();
  assert.equal(assertListing(order, 'ethereum'), null);
  assert.equal(assertOrderTimes(order, now), null);
  assert.equal(order.conduitKey, OPENSEA_CONDUIT_KEY);
  assert.equal(order.consideration[0].recipient, ARTIST_MINT_WALLET);
});

test('a second consideration, a diverted payment, or a dutch price is refused', () => {
  const extra = listing();
  extra.consideration.push({ ...extra.consideration[0], recipient: '0x0000000000000000000000000000000000000001' });
  assert.equal(assertListing(extra, 'ethereum'), 'shape');

  const diverted = listing();
  diverted.consideration[0].recipient = '0x0000000000000000000000000000000000000001';
  assert.equal(assertListing(diverted, 'ethereum'), 'recipient');

  const dutch = listing();
  dutch.consideration[0].endAmount = dutch.consideration[0].startAmount / 2n;
  assert.equal(assertListing(dutch, 'ethereum'), 'price');
});

test('a foreign zone, zone hash, or conduit is refused', () => {
  const zoned = listing();
  zoned.zone = '0x0000000000000000000000000000000000000001';
  assert.equal(assertListing(zoned, 'ethereum'), 'zone');

  const hashed = listing();
  hashed.zoneHash = `0x${'11'.repeat(32)}`;
  assert.equal(assertListing(hashed, 'ethereum'), 'zone_hash');

  const conduit = listing();
  conduit.conduitKey = ZERO_HASH;
  assert.equal(assertListing(conduit, 'ethereum'), 'conduit');
});

test('the wrong collection, chain, or token standard is refused', () => {
  const foreign = listing();
  foreign.offer[0].token = '0x0000000000000000000000000000000000000001';
  assert.equal(assertListing(foreign, 'ethereum'), 'contract');

  const wrongChain = listing();
  assert.equal(assertListing(wrongChain, 'base'), 'chain');

  const as1155 = listing();
  as1155.offer[0].itemType = 3;
  assert.equal(assertListing(as1155, 'ethereum'), 'standard');
});

test('an expired, inverted, or overlong window is refused', () => {
  const now = 1_700_000_000;
  const over = listing();
  over.startTime = BigInt(now - 10);
  over.endTime = BigInt(now - 1);
  assert.equal(assertOrderTimes(over, now), 'expired');

  const inverted = listing();
  inverted.startTime = BigInt(now + 100);
  inverted.endTime = BigInt(now + 50);
  assert.equal(assertOrderTimes(inverted, now), 'window');

  const long = listing();
  long.startTime = BigInt(now);
  long.endTime = BigInt(now + 181 * 24 * 60 * 60);
  assert.equal(assertOrderTimes(long, now), 'duration');
});

test('a WETH offer must pay the bidder and use canonical WETH', () => {
  const start = nowStart();
  const offer = buildOffer({
    offerer: '0x00000000000000000000000000000000000000aa',
    contract: voidCol!.address,
    tokenId: 4n,
    standard: 'erc721',
    quantity: 1n,
    priceWei: 10n ** 16n,
    weth: WETH.ethereum,
    counter: 0n,
    startTime: start,
    endTime: start + 3600n,
  });
  assert.equal(assertOffer(offer, 'ethereum'), null);

  offer.consideration[0].recipient = ARTIST_MINT_WALLET;
  assert.equal(assertOffer(offer, 'ethereum'), 'recipient');

  const fake = buildOffer({
    offerer: '0x00000000000000000000000000000000000000aa',
    contract: voidCol!.address,
    tokenId: 4n,
    standard: 'erc721',
    quantity: 1n,
    priceWei: 10n ** 16n,
    weth: ZERO_ADDRESS,
    counter: 0n,
    startTime: start,
    endTime: start + 3600n,
  });
  assert.equal(assertOffer(fake, 'ethereum'), 'weth_token');
});

test('a checksummed studio signature still recovers after the order is stored', async () => {
  const account = privateKeyToAccount(generatePrivateKey());
  const start = nowStart();
  const order = buildListing({
    offerer: getAddress(account.address),
    contract: voidCol!.address,
    tokenId: 4n,
    standard: 'erc721',
    quantity: 1n,
    priceWei: 10n ** 16n,
    counter: 0n,
    startTime: start,
    endTime: start + 3600n,
  });
  const signature = await account.signTypedData({
    domain: seaportDomain(1),
    types: EIP_712_ORDER_TYPES,
    primaryType: 'OrderComponents',
    message: order,
  });
  const stored = parseComponents(jsonComponents(order));
  const who = await recoverOrderOfferer(stored, signature, 1);
  assert.equal(who.toLowerCase(), account.address.toLowerCase());
});

test('a partial fill does not retire the listing', () => {
  assert.equal(
    fillBookUpdate({ filledLog: false, totalFilled: 1n, offerAmount: 5n, cancelled: false }),
    'reject',
  );
  assert.equal(
    fillBookUpdate({ filledLog: true, totalFilled: 1n, offerAmount: 5n, cancelled: false }),
    'keep',
  );
  assert.equal(
    fillBookUpdate({ filledLog: false, totalFilled: 1n, offerAmount: 1n, cancelled: false }),
    'retire',
  );
  assert.equal(
    fillBookUpdate({ filledLog: false, totalFilled: 0n, offerAmount: 1n, cancelled: true }),
    'reject',
  );
});
