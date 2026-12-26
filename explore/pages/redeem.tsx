import { useEffect, useMemo, useRef, useState } from 'react';
import Head from 'next/head';
import { X_PROFILE, getWorksBySeries, type ExploreWork } from '../config/catalog';
import { AFTERGLOW, AFTERGLOW_TOKEN_ID, AFTERGLOW_UNLOCK_UTC, BURNOUT, burnoutHttpUrl } from '../config/burnout';
import { afterglowNow, useAfterglowUnlocked } from '../lib/afterglowLock';
import { CanvasLook } from '../components/CanvasLook';
import { CollectorFold } from '../components/CollectorFold';
import { WorkStage } from '../components/WorkStage';
import { ThemeGlyph, WayArrow } from '../components/Marks';
import { observeStillUrl } from '../lib/mediaUrl';

const FEATURE_SIZES = '(max-width: 719px) 92vw, 1040px';
const DARK_BOOT = `try{if(localStorage.getItem("nikx-redeem-revealed")==="1"&&Date.now()>=Date.parse("2026-11-04T00:00:00Z"))document.documentElement.classList.add("rd-dark")}catch(e){}`;

const PAGE_URL = 'https://explore.nikxart.xyz/redeem';
const LIVE_TITLE = 'Afterglow · Burn One.. Redeem One · Nikxname';
const LOCK_TITLE = 'Burn One.. Redeem One · Nikxname';
const LIVE_DESC =
  'Burn one Burnout, redeem one Afterglow. Live now on Manifold.. nothing to pay beyond gas. By Nikxname.';
const SHARE = `https://explore.nikxart.xyz${AFTERGLOW.shareImageUrl}`;
const SHARE_ALT = 'Burnout and Afterglow side by side in pewter frames. Burn One.. Redeem One.';

function countLine(now: number): string {
  const left = Date.parse(AFTERGLOW_UNLOCK_UTC) - now;
  if (left <= 60_000) return 'any moment now..';
  const min = Math.max(1, Math.ceil(left / 60_000));
  return `in ${min} min..`;
}

export default function RedeemPage() {
  const open = useAfterglowUnlocked();
  const [lit, setLit] = useState(false);
  const [selected, setSelected] = useState<ExploreWork | null>(null);
  const [reveal, setReveal] = useState<'sealed' | 'playing' | 'revealed'>('sealed');
  const [reduce, setReduce] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [count, setCount] = useState('any moment now..');
  const [live, setLive] = useState('');
  const [fadeCta, setFadeCta] = useState(false);
  const [look, setLook] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const frameRef = useRef<HTMLButtonElement>(null);
  const explorerUrl = burnoutHttpUrl(BURNOUT.explorerUrl);
  const works = useMemo(() => getWorksBySeries('side-notes'), [open]);
  const burnoutWork = works.find((work) => work.tokenId === 1) ?? null;
  const afterglowWork = works.find((work) => work.tokenId === AFTERGLOW_TOKEN_ID) ?? null;

  useEffect(() => {
    document.documentElement.classList.add('bo-page');
    return () => {
      document.documentElement.classList.remove('bo-page', 'rd-dark');
    };
  }, []);

  useEffect(() => {
    setHydrated(true);
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setReduce(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  useEffect(() => {
    document.title = open ? LIVE_TITLE : LOCK_TITLE;
  }, [open]);

  useEffect(() => {
    if (!open) {
      setReveal('sealed');
      setFadeCta(false);
      setLit(false);
      return;
    }
    let stored = false;
    try {
      stored = localStorage.getItem('nikx-redeem-revealed') === '1';
    } catch {
      stored = false;
    }
    if (stored) {
      setReveal('revealed');
      setFadeCta(false);
      setLive('Afterglow, revealed. Burn & Redeem is now open.');
      return;
    }
    setLive('');
  }, [open]);

  useEffect(() => {
    if (open) return;
    const tick = () => setCount(countLine(afterglowNow()));
    tick();
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, [open]);

  useEffect(() => {
    if (reveal === 'revealed') frameRef.current?.focus();
  }, [reveal]);

  const finish = (fade: boolean) => {
    setReveal('revealed');
    setFadeCta(fade);
    try {
      localStorage.setItem('nikx-redeem-revealed', '1');
    } catch {
      /* The reveal still completes on this visit. */
    }
    setLive('Afterglow, revealed. Burn & Redeem is now open.');
  };

  const burn = () => {
    if (!open || reveal !== 'sealed') return;
    setLit(false);
    const el = videoRef.current;
    if (reduce || !el) {
      finish(!reduce);
      document.documentElement.classList.add('rd-dark');
      return;
    }
    document.documentElement.classList.add('rd-dark');
    setReveal('playing');
    const timer = window.setTimeout(() => finish(true), 8000);
    const done = () => {
      window.clearTimeout(timer);
      finish(true);
    };
    el.addEventListener('ended', done, { once: true });
    el.addEventListener('error', done, { once: true });
    const poster = el.previousElementSibling;
    if (poster instanceof HTMLImageElement) {
      el.style.top = `${poster.offsetTop}px`;
      el.style.left = `${poster.offsetLeft}px`;
      el.style.width = `${poster.offsetWidth}px`;
      el.style.height = `${poster.offsetHeight}px`;
    }
    el.muted = true;
    el.setAttribute('muted', '');
    void el.play().catch(done);
  };

  const revealed = open && reveal === 'revealed';
  const autoNight = open && (reduce ? reveal === 'revealed' : reveal !== 'sealed');
  const night = autoNight && !lit;
  const showVideo = hydrated && open && !reduce && reveal !== 'revealed';

  useEffect(() => {
    if (!open) return;
    let stored = false;
    try {
      stored = localStorage.getItem('nikx-redeem-revealed') === '1';
    } catch {
      stored = false;
    }
    document.documentElement.classList.toggle('rd-dark', (autoNight || stored) && !lit);
  }, [open, autoNight, lit]);

  return (
    <>
      <Head>
        <script dangerouslySetInnerHTML={{ __html: DARK_BOOT }} />
        <title>{LIVE_TITLE}</title>
        <meta name="robots" content="index,follow" />
        <meta name="description" content={LIVE_DESC} key="description" />
        <link rel="canonical" href={PAGE_URL} />
        <meta property="og:type" content="website" key="og-type" />
        <meta property="og:url" content={PAGE_URL} key="og-url" />
        <meta property="og:title" content={LIVE_TITLE} key="og-title" />
        <meta property="og:description" content={LIVE_DESC} key="og-desc" />
        <meta property="og:image" content={SHARE} key="og-image" />
        <meta property="og:image:width" content="1200" key="og-image-w" />
        <meta property="og:image:height" content="630" key="og-image-h" />
        <meta property="og:image:type" content="image/jpeg" key="og-image-type" />
        <meta property="og:image:alt" content={SHARE_ALT} key="og-image-alt" />
        <meta name="twitter:card" content="summary_large_image" key="twitter-card" />
        <meta name="twitter:title" content={LIVE_TITLE} key="twitter-title" />
        <meta name="twitter:description" content={LIVE_DESC} key="twitter-desc" />
        <meta name="twitter:image" content={SHARE} key="twitter-image" />
        <meta name="twitter:image:alt" content={SHARE_ALT} key="twitter-image-alt" />
        <link rel="preload" as="image" href="/afterglow/reveal-poster.jpg" />
        <noscript id="redeem-noscript">
          <style>{'.rd-reveal-cta.is-hidden{visibility:visible!important}.rd-reveal-btn{display:none!important}'}</style>
        </noscript>
      </Head>

      <div className={`ex bo${night ? ' is-dark' : ''}`}>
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
              onClick={() => {
                if (!autoNight) return;
                setLit((v) => !v);
              }}
              aria-label={night ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              <ThemeGlyph dark={night} />
            </button>
            <a className="ex-nav-garden" href="/garden">
              Garden
            </a>
          </div>
        </header>

        <section className="ex-series-intro ex-collection-hero">
          <p className="ex-series-label">Side Notes by Nikxname</p>
          <h1 className="ex-series-title">Burn One.. Redeem One</h1>
          <p className="ex-series-desc">
            {open
              ? 'Holders can burn one Burnout to redeem one Afterglow. Nothing to pay beyond gas.'
              : 'Holders can burn one Burnout to redeem one new work.'}
          </p>
          <p className="ex-series-label">{open ? 'LIVE ON MANIFOLD' : 'REVEAL · TUES NOV 3 · 7 PM ET'}</p>
        </section>

        <div className="bo-rule" aria-hidden="true" />

        <section className="bo-observe rd-observe" aria-label="Burn one, redeem one">
          <figure className="bo-figure">
            {revealed ? (
              <button
                ref={frameRef}
                type="button"
                className={`bo-frame ex-arrange-frame${fadeCta && !reduce ? ' rd-reveal-in' : ''}`}
                onClick={() => afterglowWork && setSelected(afterglowWork)}
              >
                <span className="ex-arrange-mat">
                  <img
                    src={AFTERGLOW.featureImageUrl}
                    width={1600}
                    height={900}
                    alt={AFTERGLOW.alt}
                    sizes={FEATURE_SIZES}
                  />
                </span>
              </button>
            ) : (
              <button
                type="button"
                className={`bo-frame ex-arrange-frame rd-reveal${reveal === 'playing' ? ' is-playing' : ''}`}
                onClick={() => burnoutWork && setSelected(burnoutWork)}
              >
                <span className="ex-arrange-mat">
                  <img
                    src="/afterglow/reveal-poster.jpg"
                    width={1600}
                    height={900}
                    alt="Burnout, waiting to burn."
                    sizes={FEATURE_SIZES}
                  />
                  {showVideo ? (
                    <video
                      ref={videoRef}
                      className="rd-reveal-video"
                      src="/afterglow/reveal.mp4"
                      poster="/afterglow/reveal-poster.jpg"
                      muted
                      playsInline
                      preload="auto"
                      aria-hidden="true"
                    />
                  ) : null}
                </span>
              </button>
            )}
            {reveal !== 'revealed' ? (
              <button
                type="button"
                className="rd-reveal-btn"
                style={reveal === 'playing' ? { visibility: 'hidden' } : undefined}
                disabled={!open ? true : undefined}
                aria-disabled={!open ? true : undefined}
                aria-describedby="rd-reveal-note"
                onClick={burn}
              >
                {open ? 'Burn it' : 'Burns at 7 PM ET'}
              </button>
            ) : null}
            {!open ? (
              <p className="rd-reveal-count" aria-live="off">
                {count}
              </p>
            ) : null}
            <p id="rd-reveal-note" className="rd-reveal-live">
              Plays the burn on screen only.. nothing happens on-chain.
            </p>
            <figcaption className="ex-afb-hint">Observe</figcaption>
          </figure>
        </section>

        <section className="bo-collect">
          <div className="bo-card rd-card">
            {open ? (
              <>
                <p className="ex-series-title">{AFTERGLOW.title}</p>
                <div className="bo-story-inner">
                  <p>
                    {AFTERGLOW.descriptionLines.map((line, index) => (
                      <span key={line}>
                        {index > 0 ? <br /> : null}
                        {line}
                      </span>
                    ))}
                  </p>
                </div>
              </>
            ) : null}
            <p className="rd-pill-row">
              <a
                className={`rd-pill rd-reveal-cta${revealed ? '' : ' is-hidden'}${
                  fadeCta && !reduce ? ' rd-reveal-cta-in' : ''
                }`}
                href={AFTERGLOW.manifoldUrl}
                target="_blank"
                rel="noopener noreferrer"
                {...(revealed ? {} : { 'aria-hidden': true as const, tabIndex: -1 as const })}
              >
                Burn & Redeem →
              </a>
              {revealed ? (
                <button
                  type="button"
                  className="rd-pill rd-observe-btn"
                  onClick={() => afterglowWork && setLook(true)}
                >
                  Observe
                </button>
              ) : null}
            </p>
            {explorerUrl ? (
              <p className="bo-verify">
                <a href={explorerUrl} target="_blank" rel="noopener noreferrer">
                  Prefer to verify first? View the contract on Etherscan <span aria-hidden="true">↗</span>
                </a>
              </p>
            ) : null}
          </div>
        </section>

        {revealed ? (
          <section className="bo-details" aria-label="Details">
            <div className="bo-details-frame">
              <div className="rd-details-lead">
                {AFTERGLOW.descriptionLines.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
              <dl className="bo-facts">
                <div>
                  <dt className="ex-series-label">Work</dt>
                  <dd>Afterglow</dd>
                </div>
                <div>
                  <dt className="ex-series-label">Token</dt>
                  <dd>#2</dd>
                </div>
                <div>
                  <dt className="ex-series-label">Contract</dt>
                  <dd>Side Notes by Nikxname</dd>
                </div>
                <div>
                  <dt className="ex-series-label">Format</dt>
                  <dd>Burn-redeem, open edition</dd>
                </div>
                <div>
                  <dt className="ex-series-label">Drop</dt>
                  <dd>Part two · Burn one Burnout to redeem one</dd>
                </div>
                <div>
                  <dt className="ex-series-label">Opened</dt>
                  <dd>Nov 3, 7 PM ET</dd>
                </div>
                <div>
                  <dt className="ex-series-label">Supply</dt>
                  <dd>One for every Burnout burned</dd>
                </div>
                <div>
                  <dt className="ex-series-label">Redeem Platform</dt>
                  <dd>Manifold</dd>
                </div>
                <div>
                  <dt className="ex-series-label">Art</dt>
                  <dd>Hand Painted on Digital Canvas by Nikxname</dd>
                </div>
                <div>
                  <dt className="ex-series-label">Standard</dt>
                  <dd>ERC-1155 on Ethereum</dd>
                </div>
                <div>
                  <dt className="ex-series-label">Resolution</dt>
                  <dd>8888 × 5000 px</dd>
                </div>
                <div>
                  <dt className="ex-series-label">Address</dt>
                  <dd>0x42db40afb8ec151a053d304a433b0da99d932786</dd>
                </div>
              </dl>
            </div>
          </section>
        ) : null}

        {live ? (
          <p className="rd-reveal-live" aria-live="polite">
            {live}
          </p>
        ) : null}

        <section className="bo-burn">
          <p>Don&apos;t burn, and it stays Burnout forever.</p>
        </section>

        {open ? (
          <details className="ex-would-drawer">
            <summary>Questions & how to burn</summary>
            <div className="bo-ask">
              <details>
                <summary>What does Burn One.. Redeem One mean?</summary>
                <p>Burn one Burnout.. receive one Afterglow, in the same transaction.</p>
              </details>
              <details>
                <summary>What happens to my Burnout?</summary>
                <p>
                  It&apos;s gone for good.. only the ones you choose to burn. Hold two, burn one, and the other stays
                  Burnout.
                </p>
              </details>
              <details>
                <summary>How do I burn?</summary>
                <p>
                  Open the Burn & Redeem page on Manifold, connect the wallet holding Burnout, and sign. The first
                  burn asks for a one-time approval for Manifold&apos;s Burn Redeem extension on this collection only.
                  Nothing to pay beyond gas.
                </p>
              </details>
              <details>
                <summary>Do I have to burn?</summary>
                <p>No. Don&apos;t burn, and it stays Burnout forever.</p>
              </details>
              <details>
                <summary>Where does Afterglow show up?</summary>
                <p>In your wallet once it confirms.. and in your Garden and Atelier here within about a minute.</p>
              </details>
              <details>
                <summary>How to check it&apos;s real</summary>
                <p>
                  {explorerUrl ? (
                    <a href={explorerUrl} target="_blank" rel="noopener noreferrer">
                      Open the contract on Etherscan
                    </a>
                  ) : (
                    <>Open the contract on Etherscan</>
                  )}
                  . The contract name reads {BURNOUT.contractName}, and it was deployed by the same wallet that holds
                  the other contracts. Match the address, {BURNOUT.contractAddress}, against the one in your
                  wallet&apos;s transaction screen, character for character.
                </p>
              </details>
              <details>
                <summary>Something looks wrong?</summary>
                <p>Write to us. A real person reads every note.</p>
              </details>
            </div>
          </details>
        ) : null}

        <nav className="ex-collection-next" aria-label="Burnout">
          <a href="/burnout">
            <span className="ex-collection-next-kicker">Where it began</span>
            <span className="ex-collection-next-name">Burnout</span>
            <span className="ex-collection-next-arrow" aria-hidden>
              <WayArrow dir="right" />
            </span>
          </a>
        </nav>

        <footer className="ex-footer">
          <span className="ex-footer-copy">© 2026 Nikxname · Side Notes</span>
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

      {look && afterglowWork ? (
        <CanvasLook
          src={observeStillUrl(afterglowWork)}
          alt={afterglowWork.title}
          title={afterglowWork.title}
          onClose={() => setLook(false)}
        />
      ) : null}

      <WorkStage
        work={selected}
        works={[burnoutWork, revealed ? afterglowWork : null].filter((work): work is ExploreWork => Boolean(work))}
        onClose={() => setSelected(null)}
        onNavigate={setSelected}
      />
    </>
  );
}
