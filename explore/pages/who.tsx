import { useEffect, useState } from 'react';
import Head from 'next/head';
import { AnimatePresence, motion } from 'framer-motion';
import { ARTIST, X_PROFILE } from '../config/catalog';
import { whoGraph } from '../lib/discover';
import { CollectorFold } from '../components/CollectorFold';
import { WhoTimeline } from '../components/WhoTimeline';
import { ThemeGlyph } from '../components/Marks';
import { SiteBanner } from '../components/SiteBanner';
import { imageAlt } from '../lib/content';

export default function WhoPage() {
  const [dark, setDark] = useState(true);
  const [bioOpen, setBioOpen] = useState(false);
  const [expandedGem, setExpandedGem] = useState<string | null>(null);
  const activeGem = ARTIST.gems.find((g) => g.title === expandedGem);

  useEffect(() => {
    if (!expandedGem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpandedGem(null);
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [expandedGem]);

  return (
    <>
      <Head>
        <title>Who · Nikxname</title>
        <meta
          name="description"
          content="Nikxname is a digital painter. Brushstrokes as memory, stillness amid turmoil, paintings held on-chain."
          key="description"
        />
        <meta name="robots" content="index,follow" />
        <link rel="canonical" href="https://explore.nikxart.xyz/who" />
        <meta property="og:title" content="Who · Nikxname" key="og-title" />
        <meta
          property="og:description"
          content="Nikxname is a digital painter. Brushstrokes as memory, stillness amid turmoil, paintings held on-chain."
          key="og-desc"
        />
        <meta property="og:url" content="https://explore.nikxart.xyz/who" key="og-url" />
        <meta
          name="twitter:description"
          content="Nikxname is a digital painter. Brushstrokes as memory, stillness amid turmoil, paintings held on-chain."
          key="twitter-desc"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(whoGraph()).replace(/</g, '\\u003c') }}
        />
      </Head>

      <div className="glow glow-r" />
      <div className="glow glow-b" />

      <div className={`ex${dark ? '' : ' theme-light'}`}>
        <header className="ex-nav">
          <div className="ex-nav-left">
            <a className="ex-mark" href="https://nikxart.xyz">
              Nikxname
            </a>
            <nav className="ex-nav-links" aria-label="Primary">
              <a className="ex-nav-link" href="/">
                Explore
              </a>
              <a className="ex-nav-link ex-nav-who is-active" href="/who" aria-current="page">
                Who?
              </a>
              <a className="ex-nav-link" href="/marche">
                Marché
              </a>
            </nav>
          </div>
          <div className="ex-nav-right">
            <SiteBanner />
            <button
              type="button"
              className="ex-theme-btn"
              onClick={() => setDark((v) => !v)}
              aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              <ThemeGlyph dark={dark} />
            </button>
            <a className="ex-nav-garden" href="/garden">
              Garden
            </a>
          </div>
        </header>

        <section className="ex-world" id="who" aria-labelledby="world-title">
          <div className="ex-world-inner">
            <h1 className="ex-world-title" id="world-title">
              {ARTIST.worldTitle}
            </h1>
            <p className="ex-world-lead">
              {ARTIST.worldLead[0]}
              <br />
              {ARTIST.worldLead[1]}
            </p>

            <div className="ex-artist-inline">
              <div className="ex-portrait" aria-hidden="true">
                <img src={ARTIST.portrait} alt={imageAlt('who-portrait')} />
              </div>
              <div className="ex-artist-copy">
                <h2 className="ex-artist-name">{ARTIST.name}</h2>
                <p className="ex-hero-x">
                  <a
                    href={X_PROFILE}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ex-hero-x-link"
                    aria-label="Nikxname on X"
                  >
                    <svg className="ex-x-icon" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.727-8.835L1.254 2.25H8.08l4.253 5.622 5.911-5.622zm-1.161 17.52h1.833L7.084 4.126H5.117z"
                      />
                    </svg>
                    <span className="ex-hero-handle">{ARTIST.handle}</span>
                  </a>
                  <span className="ex-hero-x-sep"> | </span>
                  <span className="ex-hero-role">{ARTIST.role}</span>
                </p>
                <div className="ex-hero-bio">
                  {ARTIST.bioParagraphs.map((para) => (
                    <p key={para}>{para}</p>
                  ))}
                  <button
                    type="button"
                    className="ex-bio-more"
                    aria-expanded={bioOpen}
                    onClick={() => setBioOpen((open) => !open)}
                  >
                    Read more {bioOpen ? '▾' : '▸'}
                  </button>
                  {bioOpen
                    ? ARTIST.bioMore.map((para) => <p key={para}>{para}</p>)
                    : null}
                </div>
                <p className="ex-hero-quote">&ldquo;{ARTIST.quoteSecondary}&rdquo;</p>
              </div>
            </div>

            <div className="ex-gems">
              {ARTIST.gems.map((gem) => (
                <button
                  key={gem.title}
                  type="button"
                  className="ex-gem"
                  onClick={() => setExpandedGem(gem.title)}
                >
                  <h3 className="ex-gem-title">{gem.title}</h3>
                  <p className="ex-gem-body">
                    {gem.body.split('\n').map((line, index) => (
                      <span key={line}>
                        {index > 0 ? <br /> : null}
                        {line}
                      </span>
                    ))}
                  </p>
                </button>
              ))}
            </div>

            <WhoTimeline />
          </div>
        </section>

        <AnimatePresence>
          {activeGem && (
            <motion.div
              className="ex-gem-modal"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.28 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="gem-modal-title"
              onClick={() => setExpandedGem(null)}
            >
              <motion.div
                className="ex-gem-modal-card"
                initial={{ opacity: 0, y: 16, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.98 }}
                transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  className="ex-gem-modal-close"
                  onClick={() => setExpandedGem(null)}
                  aria-label="Close"
                >
                  ✕
                </button>
                <h3 className="ex-gem-modal-title" id="gem-modal-title">
                  {activeGem.title}
                </h3>
                <p className="ex-gem-modal-body">
                  {activeGem.body.split('\n').map((line, index) => (
                    <span key={line}>
                      {index > 0 ? <br /> : null}
                      {line}
                    </span>
                  ))}
                </p>
                <button
                  type="button"
                  className="ex-pill ex-pill--accent"
                  onClick={() => setExpandedGem(null)}
                >
                  Close
                </button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <section className="ex-ethos" id="ethos">
          <blockquote className="ex-ethos-quote">
            <p>&ldquo;{ARTIST.ethos}&rdquo;</p>
            <footer>- {ARTIST.name}</footer>
          </blockquote>
        </section>

        <p className="ex-who-inquiry">
          Galleries, press, or private notes.. <a href="/inquiries">Inquiries</a>
        </p>

        <footer className="ex-footer">
          <span className="ex-footer-copy">© 2026 Nikxname · Who</span>
          <div className="ex-footer-links">
            <a href="/marche">Marché</a>
            <a
              href={X_PROFILE}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="@nikxname on X, opens in a new tab"
            >
              X
            </a>
            <a href="/inquiries">Inquiries</a>
            <CollectorFold />
          </div>
        </footer>
      </div>
    </>
  );
}
