import { isLocked } from '../_afterglow-lock';

type RewriterElement = {
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  setInnerContent(text: string): void;
  remove(): void;
};

type RewriterText = {
  text: string;
  replace(text: string): void;
};

declare class HTMLRewriter {
  on(
    selector: string,
    handlers: {
      element?: (element: RewriterElement) => void;
      text?: (text: RewriterText) => void;
    },
  ): this;
  transform(response: Response): Response;
}

type Env = { AFTERGLOW_NOW?: string };

const TITLE = 'Burn One.. Redeem One · Nikxname';
const DESC =
  'Burn one Burnout, redeem one new work.. revealed Tuesday, Nov 3 at 7 PM ET. By Nikxname.';

export const onRequest = async (context: {
  request: Request;
  env: Env;
  next: () => Promise<Response>;
}) => {
  const res = await context.next();
  if (!isLocked(context.env)) return res;
  const type = res.headers.get('content-type') || '';
  if (!type.includes('text/html')) return res;
  const headers = new Headers(res.headers);
  headers.set('Cache-Control', 'no-store');
  return new HTMLRewriter()
    .on('title', {
      element(el) {
        el.setInnerContent(TITLE);
      },
    })
    .on('meta', {
      element(el) {
        const key = (
          el.getAttribute('property') ||
          el.getAttribute('name') ||
          ''
        ).toLowerCase();
        if (key === 'description' || key === 'og:description' || key === 'twitter:description') {
          el.setAttribute('content', DESC);
        } else if (key === 'og:title' || key === 'twitter:title') {
          el.setAttribute('content', TITLE);
        } else if (key === 'og:image' || key === 'twitter:image') {
          el.setAttribute('content', 'https://explore.nikxart.xyz/redeem/share.jpg');
        } else if (key === 'og:image:width') {
          el.setAttribute('content', '1024');
        } else if (key === 'og:image:height') {
          el.setAttribute('content', '538');
        } else if (key === 'og:image:alt' || key === 'twitter:image:alt') {
          el.setAttribute('content', 'Burn One.. Redeem One.');
        }
      },
    })
    .on('script[type="application/ld+json"]', {
      text(text) {
        text.replace(text.text.replace(/Afterglow/g, 'a new work'));
      },
    })
    .on('noscript#redeem-noscript', {
      element(el) {
        el.remove();
      },
    })
    .transform(new Response(res.body, { status: res.status, headers }));
};
