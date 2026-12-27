import { useEffect } from 'react';
import Head from 'next/head';
import { motion } from 'framer-motion';
import {
  EXPLORE_ORIGIN,
  GARDEN_URL,
  HOUSE_ROOMS,
  SECONDARY_MARKET_URL,
  houseImage,
} from '../config/house';

const fadeUp = {
  initial: { opacity: 0 },
  whileInView: { opacity: 1 },
  viewport: { once: true, amount: 0.18 },
  transition: { duration: 0.9, ease: [0.22, 1, 0.36, 1] as const },
};

function destinationForHost(hostname: string): string | null {
  const host = hostname.toLowerCase();
  if (host === 'fragment.nikxart.xyz' || host.startsWith('fragment.')) {
    return '/fragment';
  }
  return null;
}

export default function Home() {
  useEffect(() => {
    const dest = destinationForHost(window.location.hostname);
    if (dest) window.location.replace(dest);
  }, []);

  return (
    <>
      <Head>
        <title>La Maison · Nikxname</title>
        <meta
          name="description"
          content="La Maison.. a house of digital paintings by Nikxname. Walk the rooms."
        />
        <meta name="robots" content="index,follow" />
        <link rel="canonical" href="https://nikxart.xyz/" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@graph': [
                {
                  '@type': 'Person',
                  '@id': 'https://explore.nikxart.xyz/who#artist',
                  name: 'Nikxname',
                  jobTitle: 'Digital artist',
                  url: 'https://explore.nikxart.xyz/who',
                  sameAs: ['https://x.com/nikxname', 'https://opensea.io/nikxname'],
                },
                {
                  '@type': 'WebSite',
                  name: 'La Maison · Nikxname',
                  url: 'https://nikxart.xyz/',
                  description:
                    'The entrance to Nikxname’s digital paintings. The rooms open onto the theatre.',
                  publisher: { '@id': 'https://explore.nikxart.xyz/who#artist' },
                },
              ],
            }).replace(/</g, '\\u003c'),
          }}
        />
      </Head>

      <div className="house">
        <nav className="nav house-nav" aria-label="La Maison">
          <div className="nav-left">
            <a className="nav-mark" href="/">
              Nikxname
            </a>
            <div className="nav-links">
              <a className="house-nav-explore" href={EXPLORE_ORIGIN}>
                Explore
              </a>
              <a className="house-nav-explore" href={`${EXPLORE_ORIGIN}/who`}>
                Who?
              </a>
              <a className="house-nav-explore" href={`${EXPLORE_ORIGIN}/marche`}>
                Marché
              </a>
            </div>
          </div>
          <div className="nav-right">
            <a className="house-nav-garden" href={GARDEN_URL}>
              Garden
            </a>
          </div>
        </nav>

        <motion.section
          className="house-hero"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1.15, ease: [0.22, 1, 0.36, 1] }}
        >
          <h1 className="house-title">La Maison</h1>
          <p className="house-lead">A quiet entrance.. the rooms hold the work.</p>
        </motion.section>

        <main className="house-rooms" aria-label="The Rooms">
          {HOUSE_ROOMS.map((room, i) => (
            <motion.article key={room.id} className="house-panel" {...fadeUp}>
              <a className="house-panel-frame" href={room.href} aria-label={`Discover ${room.label}`}>
                <img
                  src={houseImage(room.image, i === 0 ? 2200 : 1800)}
                  alt={room.imageAlt}
                  loading={i === 0 ? 'eager' : 'lazy'}
                  decoding="async"
                  fetchPriority={i === 0 ? 'high' : 'low'}
                  style={room.objectPosition ? { objectPosition: room.objectPosition } : undefined}
                />
                <span className="house-panel-veil" aria-hidden="true" />
                <span className="house-panel-copy">
                  <span className="house-panel-tagline">{room.tagline}</span>
                  <span className="house-panel-title">{room.label}</span>
                  <span className="house-discover" aria-hidden="true">
                    Discover
                  </span>
                </span>
              </a>
            </motion.article>
          ))}
        </main>

        <motion.section className="house-close" {...fadeUp}>
          <p className="house-kicker">Patrons</p>
          <h2 className="house-close-title">
            <span className="house-garden-word">
              Gard
              <span className="house-garden-en">
                en
                <span className="house-garden-fly" aria-hidden="true">
                  <img src="/garden/butterfly-dark.png" alt="" draggable={false} />
                </span>
              </span>
            </span>
          </h2>
          <p className="house-lead">
            Hold a work.. a garden opens.
            <br />
            An Atelier to hang what you keep.
          </p>
          <a className="house-discover" href={GARDEN_URL}>
            Enter the Garden
          </a>
        </motion.section>

        <footer className="house-footer">
          <span>© 2026 Nikxname · La Maison</span>
          <div className="house-footer-right">
            <a href={SECONDARY_MARKET_URL}>Marché</a>
            <a
              href="https://x.com/nikxname"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="@nikxname on X, opens in a new tab"
            >
              X
            </a>
            <a href="https://explore.nikxart.xyz/inquiries">Inquiries</a>
            <a href={`${EXPLORE_ORIGIN}/collectors`} aria-label="Open the collectors room">
              Collectors
            </a>
          </div>
        </footer>
      </div>
    </>
  );
}
