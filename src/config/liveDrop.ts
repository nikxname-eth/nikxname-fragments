/** Header LIVE pill and the Marché mint banner. Change this object for the next drop. */
export const LIVE_DROP = {
  label: 'LIVE',
  href: '/burnout',
  start: '2026-10-29T19:00:00-04:00',
  end: '2026-11-01T22:00:00-05:00',
} as const;

export const EXPLORE_ORIGIN = 'https://explore.nikxart.xyz';

export function liveDropOpen(now = Date.now()): boolean {
  const start = Date.parse(LIVE_DROP.start);
  const end = Date.parse(LIVE_DROP.end);
  return Number.isFinite(start) && Number.isFinite(end) && now >= start && now < end;
}
