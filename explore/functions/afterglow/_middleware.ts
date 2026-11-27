import { isLocked } from '../_afterglow-lock';

type Env = { AFTERGLOW_NOW?: string };

export const onRequest = async (context: {
  request: Request;
  env: Env;
  next: () => Promise<Response>;
}) => {
  if (!isLocked(context.env)) return context.next();
  const path = new URL(context.request.url).pathname;
  if (path.endsWith('/reveal-poster.jpg')) return context.next();
  const file = path.split('/').pop() || '';
  if (file.includes('.')) {
    return new Response('Not found', {
      status: 404,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  return context.next();
};
