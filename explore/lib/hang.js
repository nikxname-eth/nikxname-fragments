import hangJson from '../data/hang.json';

/** @typedef {{ url: string, url1280: string, w: number, h: number, small: boolean }} HangStill */

/** The one still for a work. Null when this build has no hang file yet. */
export function hangFor(work) {
  const id = typeof work === 'string' ? work : work?.id;
  const row = id ? hangJson[id] : null;
  if (!row || !row.v) return null;
  const v = row.v;
  return {
    url: `/hang/${id}.jpg?v=${v}`,
    url1280: `/hang/${id}-1280.jpg?v=${v}`,
    w: row.w,
    h: row.h,
    small: Boolean(row.small),
  };
}
