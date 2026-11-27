import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bannerDraw,
  cardStillUrl,
  escapeCard,
  gardenShareCopy,
  gardenShareSegment,
  isShareBot,
} from './gardenCard';

test('a looking link is a wallet or a garden name', () => {
  assert.equal(gardenShareSegment('/garden'), null);
  assert.deepEqual(gardenShareSegment('/garden/0x' + 'ab'.repeat(20)), {
    kind: 'wallet',
    id: '0x' + 'ab'.repeat(20),
  });
  assert.deepEqual(gardenShareSegment('/garden/night-room/'), { kind: 'slug', id: 'night-room' });
  assert.equal(gardenShareSegment('/garden/walls'), null);
  assert.equal(gardenShareSegment('/garden/butterfly-light.png'), null);
});

test('share bots are the unfurlers, and the card names the garden', () => {
  assert.equal(isShareBot('Twitterbot/1.0'), true);
  assert.equal(isShareBot('facebookexternalhit/1.1'), true);
  assert.equal(isShareBot('Bluesky Cardyb'), true);
  assert.equal(isShareBot('Mozilla/5.0 (compatible; Mastodon)'), true);
  assert.equal(isShareBot('Mozilla/5.0 Applebot/0'), true);
  assert.equal(isShareBot('SkypeUriPreview'), true);
  assert.equal(isShareBot('Mozilla/5.0'), false);
  assert.equal(gardenShareCopy('Night Room').title, 'The Garden of Night Room · Nikxname');
  assert.equal(gardenShareCopy('Night Room').description, 'Paintings by Nikxname, kept and hung by Night Room.');
  assert.equal(gardenShareCopy('  ').title, 'A Garden · Nikxname');
  assert.equal(gardenShareCopy('0x' + 'ab'.repeat(20)).named, false);
  assert.equal(gardenShareCopy('name.eth').named, false);
  assert.equal(escapeCard(`<b>"&'`), '&lt;b&gt;&quot;&amp;&#39;');
  assert.equal(gardenShareCopy(`<b>"&'`).title.includes("'s"), false);
});

test('the first hang is a row of frames on the card', () => {
  const row = bannerDraw(['https://assets.nikxart.xyz/a.jpg', 'https://assets.nikxart.xyz/b.jpg']);
  assert.equal(row.length, 2);
  assert.equal(row[0].left, 36);
  assert.ok(row[1].left > row[0].left);
  assert.equal(row[0].fit, 'cover');
  assert.equal(
    cardStillUrl('https://assets.nikxart.xyz/releasedfragment13.jpg'),
    'https://assets.nikxart.xyz/cdn-cgi/image/width=1200,height=630,fit=cover,gravity=auto,quality=82,format=jpeg/releasedfragment13.jpg',
  );
  assert.equal(
    cardStillUrl('/voices-of-time/devil-still.webp?v=pendant'),
    'https://explore.nikxart.xyz/voices-of-time/devil-still.webp?v=pendant',
  );
});
