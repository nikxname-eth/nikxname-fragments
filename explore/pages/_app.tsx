import type { AppProps } from 'next/app';
import Head from 'next/head';
import { useRouter } from 'next/router';
import '../styles/explore.css';
import '../styles/ladies.css';

const META = {
  title: 'Nikxname · Digital paintings',
  description:
    'Nikxname paints on-chain.. A Familiar Burn, The Void, Life Impressions, For Her.., For You.. and the 1 of 1.',
  url: 'https://explore.nikxart.xyz',
  ogImage:
    'https://assets.nikxart.xyz/cdn-cgi/image/width=1920,height=1008,fit=cover,quality=82,format=jpeg/BlossomFragments-Still.jpg',
  ogWidth: '1920',
  ogHeight: '1008',
};

export default function ExploreApp({ Component, pageProps }: AppProps) {
  const router = useRouter();
  const path = (router.asPath || '/').split('?')[0].split('#')[0] || '/';
  const ogUrl = `${META.url}${path.startsWith('/') ? path : `/${path}`}`;
  return (
    <>
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" key="viewport" />
        <meta name="description" content={META.description} key="description" />
        <meta property="og:type" content="website" key="og-type" />
        <meta property="og:url" content={ogUrl} key="og-url" />
        <meta property="og:title" content={META.title} key="og-title" />
        <meta property="og:description" content={META.description} key="og-desc" />
        <meta property="og:image" content={META.ogImage} key="og-image" />
        <meta property="og:image:width" content={META.ogWidth} key="og-image-w" />
        <meta property="og:image:height" content={META.ogHeight} key="og-image-h" />
        <meta property="og:image:type" content="image/jpeg" key="og-image-type" />
        <meta property="og:image:alt" content="Blossom Fragments · Still — Nikxname" key="og-image-alt" />
        <meta property="og:site_name" content="Nikxname" key="og-site" />
        <meta name="twitter:card" content="summary_large_image" key="twitter-card" />
        <meta name="twitter:site" content="@Nikxname" key="twitter-site" />
        <meta name="twitter:title" content={META.title} key="twitter-title" />
        <meta name="twitter:description" content={META.description} key="twitter-desc" />
        <meta name="twitter:image" content={META.ogImage} key="twitter-image" />
      </Head>
      <Component {...pageProps} />
    </>
  );
}
