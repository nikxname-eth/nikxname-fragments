import { isLocked } from './_afterglow-lock';
import { textNamesUnreleased } from '../lib/release';

type Env = { AFTERGLOW_NOW?: string; ASSETS: { fetch: (input: RequestInfo) => Promise<Response> } };

export const onRequest = async (context: {
  request: Request;
  env: Env;
  next: () => Promise<Response>;
}) => {
  const raw = context.env?.AFTERGLOW_NOW;
  const parsed = raw ? Date.parse(raw) : NaN;
  const now = Number.isFinite(parsed) ? parsed : Date.now();
  const locked = isLocked(context.env);
  const res = await context.env.ASSETS.fetch(context.request);
  const text = await res.text();
  const body = text
    .split('\n')
    .filter((line) => !(locked && /afterglow/i.test(line)) && !textNamesUnreleased(line, now))
    .join('\n');
  if (body === text) {
    return new Response(text, { status: res.status, headers: res.headers });
  }
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
};
