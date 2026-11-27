/**
 * Burnout open edition. Fill the bracketed values in this file only.
 * Times are display strings plus ISO instants for the open / closed status.
 */
export const BURNOUT = {
  contractName: 'Side Notes by Nikxname',
  contractAddress: '0x42db40afb8ec151a053d304a433b0da99d932786',
  explorerUrl: 'https://etherscan.io/address/0x42db40afb8ec151a053d304a433b0da99d932786',
  manifoldInstanceId: '3488583920',
  manifoldClaimUrl: 'https://manifold.xyz/@nikxnames-art/id/3488583920',
  openTime: '7pm today',
  closeTime: 'Sunday 10pm EST',
  windowLabel: 'Oct 29, 7 PM ET to Nov 1, 10 PM ET',
  statusOpen: 'OPEN NOW · UNTIL SUN NOV 1, 10 PM ET',
  openTimeIso: '2026-10-29T19:00:00-04:00',
  closeTimeIso: '2026-11-01T22:00:00-05:00',
  hiresImageUrl: '/burnout/burnout-8888.jpg',
  careEmail: '[CARE_EMAIL]',
} as const;

export const BURNOUT_STILLS = {
  banner: '/burnout/banner.jpg',
  bannerSquare: '/burnout/banner-square.jpg',
  canvas: '/burnout/burnout-8888.jpg',
  look: '/burnout/1_the_look.jpg',
  flame: '/burnout/2_first_flame.jpg',
  hand: '/burnout/4_dangling_hand.jpg',
  foot: '/burnout/5_just_a_foot.jpg',
  soft: '/burnout/6_soft_look.jpg',
} as const;

export function burnoutHttpUrl(value: string): string | null {
  if (!/^https?:\/\//i.test(value) || value.includes('[')) return null;
  return value;
}

export const AFTERGLOW_TOKEN_ID = 2;

export const AFTERGLOW = {
  tokenId: AFTERGLOW_TOKEN_ID,
  title: 'Afterglow',
  manifoldUrl: 'https://manifold.xyz/@nikxnames-art/id/3458058480',
  hiresImageUrl: '/afterglow/afterglow-8888.jpg?v=92',
  featureImageUrl: '/afterglow/afterglow-1600.jpg',
  previewImageUrl: '/afterglow/afterglow-480-v2.jpg',
  shareImageUrl: '/afterglow/share.jpg',
  descriptionLines: [
    'Unbothered.',
    'Moisturized.',
    'Starry-eyed.',
    'Watched it all burn.. kicked back, mesmerized under the swirl of a starry night.',
  ],
  alt: 'Afterglow by Nikxname',
  unlockUtc: '2026-11-04T00:00:00Z',
} as const;

export const AFTERGLOW_UNLOCK_UTC = AFTERGLOW.unlockUtc;
