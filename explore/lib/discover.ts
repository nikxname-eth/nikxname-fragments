import {
  ARTIST,
  LIVE_SITE,
  MANIFOLD_CREATOR,
  SERIES,
  X_PROFILE,
  getBlossomCanvasWork,
  getWorksBySeries,
  type ExploreWork,
  type SeriesId,
} from '../config/catalog';
import { getAfbSpecialEditions, voidSubgroupOf } from './chainWorks';
import { getEmbersWorks } from './embersWorks';
import { shareCardUrl } from './previews';
import { isWorkReleased } from './release';
import { collectionHref } from './sites';
import { canonicalSlug } from './workSlug';

export const EXPLORE_ORIGIN = 'https://explore.nikxart.xyz';
export const RASTER_ARTIST = 'https://www.raster.art/artist/nikxname';

const ARTIST_ID = `${EXPLORE_ORIGIN}/who#artist`;

/** Works that have a public Explore page. One row per work, canonical slug only. */
export function indexableWorks(seriesId: SeriesId): ExploreWork[] {
  if (seriesId === 'market') return [];
  const raw =
    seriesId === 'a-familiar-burn'
      ? [
          getBlossomCanvasWork('still'),
          ...getWorksBySeries(seriesId),
          ...getEmbersWorks(),
          ...getAfbSpecialEditions(),
        ]
      : getWorksBySeries(seriesId);
  const seen = new Set<string>();
  return raw.filter((work) => {
    if (work.kind === 'market' || seen.has(work.id) || !isWorkReleased(work.id)) return false;
    seen.add(work.id);
    return true;
  });
}

export function trimShare(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= 155) return flat;
  const slice = flat.slice(0, 155);
  const space = slice.lastIndexOf(' ');
  return (space > 0 ? slice.slice(0, space) : slice).trim();
}

const SERIES_META: Partial<Record<SeriesId, string>> = {
  'a-familiar-burn':
    'A Familiar Burn.. Blossom, one painting in twenty-seven fragments. Together it blooms. By Nikxname.',
  'the-void':
    'The Void.. forty-four impressionist paintings by Nikxname. A quiet meditation on existence.',
  'life-impressions':
    'Life Impressions.. snapshots of transient beauty. A pause for nature, painted by Nikxname.',
  'for-her':
    "For Her.. roses painted by Nikxname for the Moms of the world, in celebration of Mother's Day.",
  'for-you':
    'For You.. a love story in twelve painted roses. Art to give instead of flowers, by Nikxname.',
  'one-of-ones': '1 of 1.. singular works by Nikxname, each its own world, held on-chain.',
};

const WORK_META: Record<string, string> = {
  'Burn The Roses':
    'Whispers once vibrant now still, Crimson dreams in dark decay, Ripples dance, embers rise, Leaving marks along their way.',
  'Reflection Of Self':
    'Peel back the layers / Give the masks a break / Look inward through to bare / Who else is in there',
  'A Message For You..':
    "My Love, For you, I'd give it all - from barren soil, I've bloomed anew, a rose from the ashes of its own thorns, through every shade of darkness.",
  'Echo From Within':
    'Echo From Within · Part 2 of 12 · For You.. · hand painted on digital canvas by Nikxname',
  'Life Impression 56': 'Two chairs on the water. The first edition in this row.. A through E.',
  'Blossom Fragments · Still': 'The full canvas.. twenty-seven fragments together.',
  'Puzzling Eye':
    'The first edition of A Familiar Burn.. nine animated eyes, before the fragments.',
};

export function seriesMetaDescription(seriesId: SeriesId): string | undefined {
  return SERIES_META[seriesId];
}

export function workShareDescription(work: ExploreWork, seriesLabel: string): string {
  const title = work.title.trim();
  const fixed = WORK_META[title];
  if (fixed) return fixed;
  const own = (work.blurb || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/Flutter Into The Embers · SIgnal\./g, 'Flutter Into The Embers · Signal.');
  if (work.seriesId === 'life-impressions' && own === 'Fleeting life moments..') return own;
  if (work.seriesId === 'life-impressions' && own) {
    const numbered = title.match(/Life Impression\s+\d+/i);
    const impression = numbered
      ? numbered[0].replace(/life impression/i, 'Life Impression')
      : title;
    return trimShare(`${own} · ${impression} · Nikxname`);
  }
  const line = own || `${title} · ${seriesLabel} · hand painted on digital canvas by Nikxname`;
  return trimShare(line);
}

function coverJpg(work: ExploreWork): string | undefined {
  const cover = work.coverUrl || '';
  if (!/^https:\/\/.+\.jpg(\?|$)/i.test(cover)) return undefined;
  return cover.split('?')[0];
}

export type DiscoverUrl = { loc: string; title: string; image?: string };

export function publicExploreUrls(): DiscoverUrl[] {
  const pages: DiscoverUrl[] = [
    { loc: `${EXPLORE_ORIGIN}/`, title: 'Explore' },
    { loc: `${EXPLORE_ORIGIN}/who`, title: 'Who' },
    { loc: `${EXPLORE_ORIGIN}/inquiries`, title: 'Inquiries' },
    { loc: `${EXPLORE_ORIGIN}/garden`, title: 'Garden' },
    { loc: `${EXPLORE_ORIGIN}/collectors`, title: 'Collectors' },
    { loc: `${EXPLORE_ORIGIN}/marche`, title: 'Marché' },
  ];
  const seen = new Set(pages.map((page) => page.loc));
  const push = (loc: string, title: string, image?: string) => {
    if (seen.has(loc)) return;
    seen.add(loc);
    pages.push(image ? { loc, title, image } : { loc, title });
  };
  for (const series of SERIES) {
    if (series.id === 'market') continue;
    push(collectionHref(series.id), series.label);
    const slugs = new Set<string>();
    for (const work of indexableWorks(series.id)) {
      const slug = canonicalSlug(work);
      if (slugs.has(slug)) continue;
      slugs.add(slug);
      push(collectionHref(series.id, slug), work.title, coverJpg(work));
    }
  }
  return pages;
}

export function artistNode() {
  return {
    '@type': 'Person',
    '@id': ARTIST_ID,
    name: ARTIST.name,
    alternateName: 'Nik',
    jobTitle: 'Digital artist',
    url: `${EXPLORE_ORIGIN}/who`,
    image: ARTIST.portrait,
    description: ARTIST.bioMore.join(' '),
    sameAs: ['https://x.com/nikxname', 'https://opensea.io/nikxname'],
  };
}

export function exploreHomeGraph() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      artistNode(),
      {
        '@type': 'WebSite',
        '@id': `${EXPLORE_ORIGIN}/#website`,
        name: 'Nikxname',
        url: EXPLORE_ORIGIN,
        description:
          'The theatre for Nikxname’s digital paintings: A Familiar Burn, The Void, Life Impressions, For Her.., For You.., and singular 1 of 1.',
        publisher: { '@id': ARTIST_ID },
      },
      {
        '@type': 'ItemList',
        name: 'Collections',
        itemListElement: SERIES.filter((series) => series.id !== 'market').map((series, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: series.label,
          url: collectionHref(series.id),
          ...(series.lead.trim() ? { description: series.lead } : {}),
        })),
      },
    ],
  };
}

export function whoGraph() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      artistNode(),
      {
        '@type': 'ProfilePage',
        '@id': `${EXPLORE_ORIGIN}/who#page`,
        url: `${EXPLORE_ORIGIN}/who`,
        name: 'Who · Nikxname',
        mainEntity: { '@id': ARTIST_ID },
      },
    ],
  };
}

export function collectionGraph(seriesId: SeriesId, pageUrl: string, landing?: ExploreWork) {
  const series = SERIES.find((item) => item.id === seriesId);
  const artist = artistNode();
  if (landing) {
    const seriesLabel = series?.label || seriesId;
    const seriesUrl = collectionHref(seriesId);
    return {
      '@context': 'https://schema.org',
      '@graph': [
        artist,
        {
          '@type': 'VisualArtwork',
          name: landing.title,
          description: workShareDescription(landing, seriesLabel),
          url: pageUrl,
          image: shareCardUrl(landing),
          isPartOf: {
            '@type': 'CreativeWorkSeries',
            name: seriesLabel,
            url: seriesUrl,
          },
          creator: { '@id': ARTIST_ID },
          artMedium: 'Digital painting',
          artform: landing.mediaType === 'video' ? 'Digital animation' : 'Digital painting',
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Nikxname', item: `${EXPLORE_ORIGIN}/` },
            { '@type': 'ListItem', position: 2, name: seriesLabel, item: seriesUrl },
            { '@type': 'ListItem', position: 3, name: landing.title, item: pageUrl },
          ],
        },
      ],
    };
  }
  const works = seriesId === 'market' ? [] : indexableWorks(seriesId);
  const listed =
    seriesId === 'the-void'
      ? works.filter((work) => voidSubgroupOf(work) === 'artwork')
      : works;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      artist,
      {
        '@type': 'CollectionPage',
        name: series?.label || seriesId,
        description: trimShare(series?.lead || series?.description || ''),
        url: pageUrl,
        creator: { '@id': ARTIST_ID },
        mainEntity: {
          '@type': 'ItemList',
          ...(seriesId === 'the-void' ? { numberOfItems: listed.length } : {}),
          itemListElement: listed.map((work, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: work.title,
            url: collectionHref(seriesId, canonicalSlug(work)),
          })),
        },
      },
    ],
  };
}

function xml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function sitemapXml(urls: DiscoverUrl[]): string {
  const rows: string[] = [];
  for (const url of urls) {
    const image = url.image
      ? `\n    <image:image><image:loc>${xml(url.image)}</image:loc></image:image>`
      : '';
    rows.push(`  <url><loc>${xml(url.loc)}</loc>${image}\n  </url>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${rows.join('\n')}\n</urlset>\n`;
}

export function llmsText(urls: DiscoverUrl[]): string {
  const lines = [
    '# Nikxname',
    '',
    '> Nikxname is a digital painter. The work is on-chain painting: brushstrokes held so a moment can outlast the scroll. La Maison at nikxart.xyz is the entrance. The theatre, every collection, and every work live at explore.nikxart.xyz.',
    '',
    `- Artist: ${ARTIST.name} (${X_PROFILE})`,
    `- House: ${LIVE_SITE}`,
    `- Theatre: ${EXPLORE_ORIGIN}/`,
    `- Who: ${EXPLORE_ORIGIN}/who`,
    `- Inquiries: ${EXPLORE_ORIGIN}/inquiries`,
    `- Garden: ${EXPLORE_ORIGIN}/garden`,
    `- Collectors: ${EXPLORE_ORIGIN}/collectors`,
    `- Marché: ${EXPLORE_ORIGIN}/marche`,
    `- Raster: ${RASTER_ARTIST}`,
    `- Manifold: ${MANIFOLD_CREATOR}`,
    '',
    '## Collections',
    '',
  ];
  for (const series of SERIES) {
    if (series.id === 'market') continue;
    lines.push(`- [${series.label}](${collectionHref(series.id)}): ${series.lead}`);
  }
  lines.push('', '## Works', '', 'Each title below is one public page. The sitemap lists the same addresses.', '');
  const works = urls.filter((url) => url.loc.split('/').length > 4);
  const voidGiftLocs = new Set(
    indexableWorks('the-void')
      .filter((work) => voidSubgroupOf(work) !== 'artwork')
      .map((work) => collectionHref('the-void', canonicalSlug(work))),
  );
  let giftLine = false;
  for (const url of works) {
    if (!giftLine && voidGiftLocs.has(url.loc)) {
      lines.push('Gifts to the collection:');
      giftLine = true;
    }
    lines.push(`- [${url.title}](${url.loc})`);
  }
  return lines.join('\n');
}
