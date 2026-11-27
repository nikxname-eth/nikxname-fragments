import { isLocked } from '../_afterglow-lock';

type Env = { AFTERGLOW_NOW?: string };

const HELD = new Set(['banner-live.jpg', 'banner-live-mobile.jpg']);

export const onRequest = async (context: {
  request: Request;
  env: Env;
  next: () => Promise<Response>;
}) => {
  if (!isLocked(context.env)) return context.next();
  const file = new URL(context.request.url).pathname.split('/').pop() || '';
  if (!HELD.has(file)) return context.next();
  return new Response('Not found', {
    status: 404,
    headers: { 'Cache-Control': 'no-store' },
  });
};
