import siteFile from '../../content/site.json';
import bannerFile from '../../content/banner.json';
import altFile from '../../content/alt.json';

const SITE_FILE = 'content/site.json';
const BANNER_FILE = 'content/banner.json';
const ALT_FILE = 'content/alt.json';

const ALT_SERIES = [
  'a-familiar-burn',
  'the-void',
  'life-impressions',
  'for-her',
  'for-you',
  'one-of-ones',
  'side-notes',
] as const;

const BANNER_LINK =
  /^(?:|\/$|\/(?:[^/].*)|https:\/\/(?:nikxart\.xyz|explore\.nikxart\.xyz|x\.com|opensea\.io|manifold\.xyz|raster\.art|www\.raster\.art)(?:[/?#].*)?)$/;

type AltWork = { id: string; title: string; alt: string };
type AltImage = {
  id: string;
  label: string;
  page: string;
  alt: string;
  needsAlt: boolean;
  decorative?: boolean;
};

function fail(file: string, field: string, message: string): never {
  throw new Error(`${file}: ${field} ${message}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function needString(file: string, field: string, value: unknown): string {
  if (typeof value !== 'string') fail(file, field, 'must be a string');
  return value;
}

function needStrings(file: string, field: string, value: unknown, length?: number): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    fail(file, field, 'must be an array of strings');
  }
  if (length != null && value.length !== length) {
    fail(file, field, `must contain ${length} strings`);
  }
  return value as string[];
}

function loadSite(raw: unknown) {
  if (!isRecord(raw)) fail(SITE_FILE, 'site', 'must be an object');
  const shared = isRecord(raw.shared) ? raw.shared : fail(SITE_FILE, 'shared', 'must be an object');
  const home = isRecord(raw.home) ? raw.home : fail(SITE_FILE, 'home', 'must be an object');
  const who = isRecord(raw.who) ? raw.who : fail(SITE_FILE, 'who', 'must be an object');
  const marche = isRecord(raw.marche) ? raw.marche : fail(SITE_FILE, 'marche', 'must be an object');
  const gemsRaw = who.gems;
  if (!Array.isArray(gemsRaw) || gemsRaw.length !== 3) {
    fail(SITE_FILE, 'who.gems', 'must contain 3 {title, body} objects');
  }
  const gems = gemsRaw.map((gem, index) => {
    const field = `who.gems[${index}]`;
    if (!isRecord(gem)) fail(SITE_FILE, field, 'must be {title, body}');
    return {
      title: needString(SITE_FILE, `${field}.title`, gem.title),
      body: needString(SITE_FILE, `${field}.body`, gem.body),
    };
  });
  return {
    shared: { ethos: needString(SITE_FILE, 'shared.ethos', shared.ethos) },
    home: {
      ethosNote: needString(SITE_FILE, 'home.ethosNote', home.ethosNote),
      afbStory: needStrings(SITE_FILE, 'home.afbStory', home.afbStory, 7),
    },
    who: {
      bioParagraphs: needStrings(SITE_FILE, 'who.bioParagraphs', who.bioParagraphs),
      bioMore: needStrings(SITE_FILE, 'who.bioMore', who.bioMore),
      quoteSecondary: needString(SITE_FILE, 'who.quoteSecondary', who.quoteSecondary),
      worldTitle: needString(SITE_FILE, 'who.worldTitle', who.worldTitle),
      worldLead: needStrings(SITE_FILE, 'who.worldLead', who.worldLead, 2),
      gems,
    },
    marche: {
      plateName: needString(SITE_FILE, 'marche.plateName', marche.plateName),
      plateSubLines: needStrings(SITE_FILE, 'marche.plateSubLines', marche.plateSubLines, 2),
      listedKicker: needString(SITE_FILE, 'marche.listedKicker', marche.listedKicker),
      lookingKicker: needString(SITE_FILE, 'marche.lookingKicker', marche.lookingKicker),
      listedLead: needString(SITE_FILE, 'marche.listedLead', marche.listedLead),
      lookingLead: needString(SITE_FILE, 'marche.lookingLead', marche.lookingLead),
    },
  };
}

function loadBanner(raw: unknown) {
  if (!isRecord(raw)) fail(BANNER_FILE, 'banner', 'must be an object');
  if (typeof raw.enabled !== 'boolean') fail(BANNER_FILE, 'enabled', 'must be a boolean');
  const text = needString(BANNER_FILE, 'text', raw.text);
  const link = needString(BANNER_FILE, 'link', raw.link);
  const endsAt = needString(BANNER_FILE, 'endsAt', raw.endsAt);
  if (endsAt !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(endsAt)) {
    fail(BANNER_FILE, 'endsAt', 'must be empty or yyyy-MM-dd');
  }
  return { enabled: raw.enabled, text, link, endsAt };
}

function resolveBannerLink(link: string): string {
  if (link === '') return '';
  if (BANNER_LINK.test(link)) return link;
  console.warn(
    `${BANNER_FILE}: link ${JSON.stringify(link)} is not an allowed path or host. The banner will render without a link.`,
  );
  return '';
}

function loadAlt(raw: unknown) {
  if (!isRecord(raw)) fail(ALT_FILE, 'alt', 'must be an object');
  if (!isRecord(raw.works)) fail(ALT_FILE, 'works', 'must be an object');
  const seen = new Set<string>();
  const works = {} as Record<(typeof ALT_SERIES)[number], AltWork[]>;
  for (const seriesId of ALT_SERIES) {
    const list = raw.works[seriesId];
    if (!Array.isArray(list)) fail(ALT_FILE, `works.${seriesId}`, 'must be an array');
    works[seriesId] = list.map((row, index) => {
      const field = `works.${seriesId}[${index}]`;
      if (!isRecord(row)) fail(ALT_FILE, field, 'must be {id, title, alt}');
      const id = needString(ALT_FILE, `${field}.id`, row.id);
      if (seen.has(id)) fail(ALT_FILE, `${field}.id`, `duplicates ${id}`);
      seen.add(id);
      return {
        id,
        title: needString(ALT_FILE, `${field}.title`, row.title),
        alt: needString(ALT_FILE, `${field}.alt`, row.alt),
      };
    });
  }
  const extra = Object.keys(raw.works).filter(
    (key) => !ALT_SERIES.includes(key as (typeof ALT_SERIES)[number]),
  );
  if (extra.length) fail(ALT_FILE, 'works', `has unknown series ${extra.join(', ')}`);
  if (!Array.isArray(raw.images)) fail(ALT_FILE, 'images', 'must be an array');
  const images = raw.images.map((row, index) => {
    const field = `images[${index}]`;
    if (!isRecord(row)) fail(ALT_FILE, field, 'must be an image slot');
    const id = needString(ALT_FILE, `${field}.id`, row.id);
    if (seen.has(`image:${id}`)) fail(ALT_FILE, `${field}.id`, `duplicates ${id}`);
    seen.add(`image:${id}`);
    if ('decorative' in row && typeof row.decorative !== 'boolean') {
      fail(ALT_FILE, `${field}.decorative`, 'must be a boolean');
    }
    if (typeof row.needsAlt !== 'boolean') fail(ALT_FILE, `${field}.needsAlt`, 'must be a boolean');
    const image: AltImage = {
      id,
      label: needString(ALT_FILE, `${field}.label`, row.label),
      page: needString(ALT_FILE, `${field}.page`, row.page),
      alt: needString(ALT_FILE, `${field}.alt`, row.alt),
      needsAlt: row.needsAlt,
    };
    if (typeof row.decorative === 'boolean') image.decorative = row.decorative;
    return image;
  });
  return { works, images };
}

export const site = loadSite(siteFile);
export const banner = loadBanner(bannerFile);
export const alt = loadAlt(altFile);
export const bannerLink = resolveBannerLink(banner.link);

const altById = new Map<string, string>();
for (const list of Object.values(alt.works)) {
  for (const row of list) altById.set(row.id, row.alt);
}

const imageById = new Map<string, string>();
for (const row of alt.images) imageById.set(row.id, row.alt);

export function torontoToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(now);
}

export function bannerVisibleAtBuild(now = new Date()): boolean {
  if (!banner.enabled || banner.text === '') return false;
  if (banner.endsAt !== '' && torontoToday(now) > banner.endsAt) return false;
  return true;
}

export function workAlt(
  work: { id: string; seriesId: string; tokenId?: number | null },
  fallback: string,
): string {
  if (work.tokenId != null) {
    const key = `${work.seriesId}:${work.tokenId}`;
    if (altById.has(key)) return altById.get(key) ?? fallback;
  }
  if (altById.has(work.id)) return altById.get(work.id) ?? fallback;
  return fallback;
}

export function imageAlt(id: string): string {
  return imageById.has(id) ? (imageById.get(id) ?? '') : '';
}
