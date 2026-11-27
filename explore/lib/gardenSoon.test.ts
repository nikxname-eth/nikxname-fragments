import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanGardenName, gardenNameKeptNote, gardenNameMessage, gardenSlug } from './gardenName';
import { addSoon, freshSoon, holderOfTransfer, type SoonHold } from './gardenSoon';

const TRANSFER_721 = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const buyer = '0x1111111111111111111111111111111111111111';
const contract = '0xa4f73c689f977a27f7f99cd1cdc9054793554730';

function topicAddr(addr: string) {
  return `0x${addr.slice(2).padStart(64, '0')}`;
}

test('the sale receipt names the wallet that received the token', () => {
  const holder = holderOfTransfer(
    [
      {
        address: contract,
        topics: [
          TRANSFER_721,
          topicAddr('0x81c306bcdc036f334ef4fb8f85a8e6be730a0763'),
          topicAddr(buyer),
          topicAddr('0x19'),
        ],
      },
    ],
    contract,
    '25',
  );
  assert.equal(holder, buyer);
});

test('a fresh acquisition is kept and an old one falls away', () => {
  const now = 1_000_000;
  const row: SoonHold = {
    seriesId: 'the-void',
    collection: 'The Void',
    contract,
    chain: 'ethereum',
    tokenId: '25',
    name: "Sky's Window",
    at: now,
  };
  const next = addSoon(
    [{ ...row, tokenId: '7', at: now - 7 * 60 * 60 * 1000 }],
    row,
    now,
  );
  assert.deepEqual(freshSoon(next, now).map((item) => item.tokenId), ['25']);
  const again = addSoon(next, { ...row, name: "Sky's Window" }, now);
  assert.equal(again.length, 1);
});

test('a garden name is one short line inside the signed message', () => {
  assert.equal(cleanGardenName('  Night   Room \n'), 'Night Room');
  assert.equal(cleanGardenName(''), '');
  assert.equal(cleanGardenName('x'.repeat(43)), null);
  assert.equal(
    gardenNameMessage(buyer, 'Night Room'),
    `Nikxname garden name\n${buyer}\nNight Room`,
  );
  assert.equal(gardenSlug('Night Room'), 'night-room');
  assert.equal(gardenSlug("Sky's Window"), 'skys-window');
  assert.equal(gardenSlug('Tom & Jerry'), 'tom-and-jerry');
  assert.equal(gardenSlug('walls'), '');
  assert.equal(gardenSlug(`0x${'a'.repeat(40)}`), '');
  const href = 'https://explore.nikxart.xyz/garden/night-room';
  assert.equal(
    gardenNameKeptNote('Night Room', href, true),
    `Night Room is on the gate. The looking link is ${href}.`,
  );
  assert.equal(
    gardenNameKeptNote('Night Room', 'https://explore.nikxart.xyz/garden/0xabc', false),
    'Night Room is on the gate. That link is already kept, so the looking link stays https://explore.nikxart.xyz/garden/0xabc.',
  );
});
