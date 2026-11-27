import rows from '../data/releases.json';

type ReleaseRow = { workId: string; slug: string; releaseAt: string };

const list = rows as ReleaseRow[];

export function releaseAtFor(workId: string): number | null {
  const row = list.find((item) => item.workId === workId);
  if (!row?.releaseAt) return null;
  const at = Date.parse(row.releaseAt);
  return Number.isFinite(at) ? at : null;
}

export function isWorkReleased(workId: string, now = Date.now()): boolean {
  const at = releaseAtFor(workId);
  if (at == null) return true;
  return now >= at;
}

export function nextReleaseIn(now = Date.now()): number | null {
  let wait: number | null = null;
  for (const row of list) {
    const at = Date.parse(row.releaseAt);
    if (!Number.isFinite(at) || at <= now) continue;
    const delta = at - now;
    wait = wait == null ? delta : Math.min(wait, delta);
  }
  return wait;
}

/** A line of llms.txt or a sitemap blurb that names a work still inside its releaseAt. */
export function textNamesUnreleased(text: string, now = Date.now()): boolean {
  const urls = text.match(/https?:\/\/[^\s)>\]]+/gi) || [];
  for (const raw of urls) {
    let path = '';
    try {
      path = new URL(raw).pathname;
    } catch {
      continue;
    }
    if (lockedRelease(path, now)) return true;
    const parts = path.split('/').filter(Boolean);
    const last = parts[parts.length - 1];
    if (!last) continue;
    let slug = last;
    try {
      slug = decodeURIComponent(last);
    } catch {
      slug = last;
    }
    if (lockedRelease(`/${slug}/file`, now)) return true;
  }
  return false;
}

export function lockedRelease(pathname: string, now = Date.now()): boolean {
  const path = pathname.split('?')[0];
  const hang = path.match(/^\/hang\/([^/]+?)(?:-1280)?\.jpg$/i);
  if (hang) {
    const at = releaseAtFor(decodeURIComponent(hang[1]));
    return at != null && now < at;
  }
  const folder = path.match(/^\/([^/]+)\/[^/]+$/);
  if (!folder) return false;
  const slug = decodeURIComponent(folder[1]);
  const row = list.find((item) => item.slug === slug);
  if (!row) return false;
  const at = Date.parse(row.releaseAt);
  return Number.isFinite(at) && now < at;
}
