import { useEffect, useState } from 'react';
import Head from 'next/head';
import {
  WOULD_IT_BANNER,
  WOULD_IT_LIST_ETH,
  WOULD_IT_PANEL_A,
  WOULD_IT_PANEL_B,
  WOULD_IT_PANEL_C,
  WOULD_IT_PANEL_LIST_AT,
  WOULD_IT_PANEL_REVEAL_AT,
  WOULD_IT_SHARE,
  WOULD_PANELS,
  WOULD_SETS,
  wouldItOpenSeaItem,
  wouldItTokenId,
  wouldPanelListed,
  wouldPanelRevealed,
  wouldPanelSoonLabel,
  wouldPanelThumb,
  type WouldPanelRow,
} from '../config/would-it';
import { CanvasLook } from '../components/CanvasLook';
import { CollectorFold } from '../components/CollectorFold';
import { ThemeGlyph } from '../components/Marks';
import { willItLookSrc, willItPreviewSrc } from '../lib/willItWorks';

const PAGE_URL = 'https://explore.nikxart.xyz/will-it';
const PAGE_TITLE = 'Will It.. · Nikxname';
const PAGE_DESC = 'To be revealed one panel at a time.';

function ReloadPrompt() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    const loaded = Date.now();
    const revealAt = Date.parse(WOULD_IT_PANEL_REVEAL_AT[3] ?? '');
    const listAt = Date.parse(WOULD_IT_PANEL_LIST_AT[3] ?? '');
    const tick = () => {
      const n = Date.now();
      if (listAt && n >= listAt && loaded < listAt) {
        setMsg(`Panel 3 is listed at ${WOULD_IT_LIST_ETH} ETH. Reload to see live availability.`);
      } else if (revealAt && n >= revealAt && loaded < revealAt) {
        setMsg('Panel 3 metadata is updating. Reload to see the new work.');
      }
    };
    tick();
    const id = window.setInterval(tick, 8000);
    return () => window.clearInterval(id);
  }, []);
  if (!msg) return null;
  return (
    <div className="ex-reload-prompt" role="status">
      <p>{msg}</p>
      <button type="button" onClick={() => window.location.reload()}>
        Reload
      </button>
    </div>
  );
}

export default function WillItPage() {
  const [dark, setDark] = useState(true);
  const [showTop, setShowTop] = useState(false);
  const [look, setLook] = useState(false);
  const [lookSet, setLookSet] = useState(false);
  const [lookPanel, setLookPanel] = useState<(typeof WOULD_PANELS)[number]>(1);
  const [market, setMarket] = useState<Record<string, WouldPanelRow>>({});

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 360);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('view') === 'set') {
      setLookSet(true);
      setLook(true);
    }
  }, []);

  const closeLook = () => {
    setLook(false);
    setLookSet(false);
    const url = new URL(window.location.href);
    if (url.searchParams.get('view') !== 'set') return;
    url.searchParams.delete('view');
    const next = `${url.pathname}${url.searchParams.toString() ? `?${url.searchParams}` : ''}${url.hash}`;
    window.history.replaceState(window.history.state, '', next);
  };

  useEffect(() => {
    let alive = true;
    fetch('/api/will-it')
      .then((r) => r.json())
      .then((d: { ok?: boolean; panels?: Record<string, WouldPanelRow> }) => {
        if (alive && d?.ok && d.panels) setMarket(d.panels);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  return (
    <>
      <Head>
        <title>{PAGE_TITLE}</title>
        <meta name="robots" content="noindex,nofollow,noarchive" />
        <meta name="googlebot" content="noindex,nofollow,noarchive" />
        <meta name="description" content={PAGE_DESC} key="description" />
        <meta property="og:type" content="website" key="og-type" />
        <meta property="og:url" content={PAGE_URL} key="og-url" />
        <meta property="og:title" content={PAGE_TITLE} key="og-title" />
        <meta property="og:description" content={PAGE_DESC} key="og-desc" />
        <meta property="og:image" content={WOULD_IT_SHARE} key="og-image" />
        <meta property="og:image:width" content="2400" key="og-image-w" />
        <meta property="og:image:height" content="946" key="og-image-h" />
        <meta property="og:image:type" content="image/jpeg" key="og-image-type" />
        <meta property="og:image:alt" content="Will It.. — three frames hung as a set" key="og-image-alt" />
        <meta name="twitter:card" content="summary_large_image" key="twitter-card" />
        <meta name="twitter:title" content={PAGE_TITLE} key="twitter-title" />
        <meta name="twitter:description" content={PAGE_DESC} key="twitter-desc" />
        <meta name="twitter:image" content={WOULD_IT_SHARE} key="twitter-image" />
      </Head>

      <div className="glow glow-r" />
      <div className="glow glow-b" />

      <div className={`ex ex-would${dark ? '' : ' theme-light'}`}>
        <header className="ex-nav">
          <div className="ex-nav-left">
            <a className="ex-mark" href="https://nikxart.xyz">
              Nikxname
            </a>
            <nav className="ex-nav-links" aria-label="Primary">
              <a className="ex-nav-link" href="/">
                Explore
              </a>
              <a className="ex-nav-link ex-nav-who" href="/who">
                Who?
              </a>
              <a className="ex-nav-link" href="/marche">
                Marché
              </a>
            </nav>
          </div>
          <div className="ex-nav-right">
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

        <section className="ex-series-intro ex-collection-hero">
          <p className="ex-series-label">A Familiar Burn · 3 canvas artwork</p>
          <h1 className="ex-series-title">Will It..</h1>
          <p className="ex-series-desc">To be revealed one panel at a time</p>
        </section>

        <section className="ex-would-hero" aria-label="Triptych">
          <figure className="ex-would-banner">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={WOULD_IT_BANNER}
              alt="Will It.. — three frames hung as a set. All three canvases are open."
            />
          </figure>
          <p className="ex-would-hang-note">Three frames, hung as a set. A Triptych</p>
        </section>

        <div className="ex-grid-wrap ex-would-wrap">
          <section className="ex-would-copy">
            <p>
              These are minted. Fifteen editions on the A Familiar Burn contract: five unique sets,
              labeled <strong>A, B, C, D,</strong> and <strong>E</strong>. Each set is three panels
              (1–3) that make the full canvas.
            </p>
            <p>
              Collectors may gather any three panels as a full set. Some will hunt a single letter.
              That hunt is part of the work.
            </p>
          </section>

          <details className="ex-would-drawer">
            <summary>
              The sets
              <span>A–E · fifteen editions</span>
            </summary>
            <section className="ex-would-sets" aria-label="Letter sets">
              {WOULD_SETS.map((letter) => (
                <div key={letter} className="ex-would-set">
                  <h2>
                    Set {letter}
                    <span>Panels 1–3</span>
                  </h2>
                  <div className="ex-would-set-grid">
                    {WOULD_PANELS.map((panel) => {
                      const open = wouldPanelRevealed(panel);
                      const tokenId = wouldItTokenId(letter, panel);
                      const row = market[`${letter}${panel}`];
                      const listed = wouldPanelListed(panel);
                      const status = row?.status ?? (listed ? 'available' : 'soon');
                      const href = wouldItOpenSeaItem(tokenId);
                      const sub =
                        row?.label ||
                        (listed
                          ? `Listed · ${WOULD_IT_LIST_ETH} ETH`
                          : wouldPanelSoonLabel(panel));
                      return (
                        <a
                          key={panel}
                          className={`ex-card${status === 'sold' ? ' is-sold' : ''}`}
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <span className="ex-card-media ex-would-set-media">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={wouldPanelThumb(panel)}
                              alt=""
                              loading="lazy"
                              decoding="async"
                            />
                            {!open && status !== 'sold' ? (
                              <span className="ex-would-veil">Unrevealed</span>
                            ) : null}
                            {status === 'sold' ? <span className="ex-would-sold">Sold</span> : null}
                          </span>
                          <span className="ex-card-meta">
                            <span className="ex-card-title">
                              {letter}
                              {panel}
                            </span>
                            <span className={`ex-would-status is-${status}`}>
                              <span className="ex-would-status-dot" aria-hidden="true" />
                              {sub}
                            </span>
                            {row?.offer ? (
                              <span className="ex-would-offer">Offer {row.offer}</span>
                            ) : null}
                          </span>
                        </a>
                      );
                    })}
                  </div>
                </div>
              ))}
            </section>
          </details>

          <section className="ex-would-copy ex-would-copy--after">
            <p>
              A triptych as three canvases is multifold. Economical structure. Belief in the value
              of the painting — that it can exist through fractional ownership. One does not need to
              own every panel to enjoy it. Ownership brings its own value.
            </p>
            <p>
              Each panel can also stand wholly on its own, should someone desire it, and that adds
              to the story of the work.
            </p>
            <p>
              As canvases reveal, patrons are welcome to place offers on unrevealed tokens if they
              wish to get ahead of the launch. Each listed panel is{' '}
              <strong>{WOULD_IT_LIST_ETH} ETH</strong>. Panel 3 — the last remaining — becomes
              available at <strong>8PM EST, 21 September</strong>. Metadata updates around{' '}
              <strong>7:50PM</strong>.
            </p>
          </section>

          <section className="ex-would-panel">
            <p className="ex-would-gold">Take a closer look..</p>
            <button
              type="button"
              className="ex-would-panel-btn"
              onClick={() => setLook(true)}
              aria-label={`Observe Panel 0${lookPanel}, true size`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={willItPreviewSrc(lookPanel)}
                alt={`Will It.. · Panel 0${lookPanel}`}
                loading="lazy"
                decoding="async"
              />
            </button>
            <p className="ex-would-panel-hint">Observe</p>
            <div className="ex-would-panel-switch" role="tablist" aria-label="Panel">
              {WOULD_PANELS.map((n) => (
                <button
                  key={n}
                  type="button"
                  role="tab"
                  aria-selected={lookPanel === n}
                  className={lookPanel === n ? 'is-on' : ''}
                  onClick={() => setLookPanel(n)}
                >
                  Panel 0{n}
                </button>
              ))}
            </div>
          </section>

          <hr className="ex-would-rule" />

          <footer className="ex-footer">
            <span className="ex-footer-copy">© 2026 Nikxname · A Familiar Burn</span>
            <div className="ex-footer-links">
              <a href="/marche">Marché</a>
              <a
                href="https://x.com/nikxname"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="@nikxname on X, opens in a new tab"
              >
                X
              </a>
              <CollectorFold />
            </div>
          </footer>
        </div>

        {showTop ? (
          <button
            type="button"
            className="ex-garden-to-top"
            aria-label="Back to top"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M6 14l6-6 6 6"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        ) : null}
      </div>

      <ReloadPrompt />

      {look ? (
        <CanvasLook
          src={willItLookSrc(lookPanel)}
          alt={`Will It.. · Panel 0${lookPanel}`}
          title={`Will It.. · Panel 0${lookPanel}`}
          onClose={closeLook}
          setView={{
            start: lookSet,
            sources: [WOULD_IT_PANEL_A, WOULD_IT_PANEL_B, `${WOULD_IT_PANEL_C}?v=open`],
            labels: [
              'Will It.. Panel 01',
              'Will It.. Panel 02',
              'Will It.. Panel 03',
            ],
            onPick: (i) => setLookPanel(WOULD_PANELS[i] ?? 1),
          }}
          nav={
            <div className="ex-would-panel-switch" role="tablist" aria-label="Panel">
              {WOULD_PANELS.map((n) => (
                <button
                  key={n}
                  type="button"
                  role="tab"
                  aria-selected={lookPanel === n}
                  className={lookPanel === n ? 'is-on' : ''}
                  onClick={() => setLookPanel(n)}
                >
                  Panel 0{n}
                </button>
              ))}
            </div>
          }
        />
      ) : null}
    </>
  );
}
