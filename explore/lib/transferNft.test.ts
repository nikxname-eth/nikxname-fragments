import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tailMatches, transferCalldata, transferGuard } from './transferNft';

const STUDIO = '0x81c306bcdc036f334ef4fb8f85a8e6be730a0763';
const CONTRACT = '0x07f3bfe5ca8d84108df5c020f885d1d6bf40585e';
const EYE = '0x38f55f77ce4087e1c3fbf4873fec69f2a2c2037e';

test('a transfer refuses the studio, the contract, and the empty address', () => {
  assert.equal(transferGuard(EYE, CONTRACT, STUDIO), null);
  assert.match(transferGuard(STUDIO, CONTRACT, STUDIO) || '', /studio/);
  assert.match(transferGuard(CONTRACT, CONTRACT, STUDIO) || '', /contract/);
  assert.match(
    transferGuard('0x0000000000000000000000000000000000000000', CONTRACT, STUDIO) || '',
    /empty/,
  );
});

test('the last four characters must match the resolved address', () => {
  assert.equal(tailMatches(EYE, '037e'), true);
  assert.equal(tailMatches(EYE, '037E'), true);
  assert.equal(tailMatches(EYE, '037f'), false);
  assert.equal(tailMatches(EYE, '37e'), false);
});

test('erc721 calldata is a safe transfer of one token', () => {
  const data = transferCalldata({
    standard: 'erc721',
    from: STUDIO,
    to: EYE,
    tokenId: 7n,
    quantity: 1n,
  });
  assert.equal(data.startsWith('0x42842e0e'), true);
  assert.equal(data.includes('037e'), true);
  assert.equal(data.slice(-64), 7n.toString(16).padStart(64, '0'));
});
