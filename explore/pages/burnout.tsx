import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Head from 'next/head';
import { X_PROFILE, getWorksBySeries, type ExploreWork } from '../config/catalog';
import { BURNOUT, burnoutHttpUrl } from '../config/burnout';
import { withAfterglowForce } from '../lib/afterglowGate';
import { hangFor } from '../lib/hang';
import { CollectorFold } from '../components/CollectorFold';
import { WorkStage } from '../components/WorkStage';
import { ThemeGlyph, WayArrow } from '../components/Marks';

const CANVAS_ALT =
  'Pepe lies on a red and white chevron roof, eyes half closed, as flames rise from the word MUSE';

const STORY = `It's been a long few months..
heads down, hands busy.
A move to a new place.
A few challenges along the way.

Here he is.. tired, maybe relieved,
stretched out on the roof
while the MUSE burns quietly beside him.

This one is a breath.
Soon.. back to regularly scheduled programming.`;

const FACTS: { label: string; value: string }[] = [
  { label: 'Work', value: 'Burnout' },
  { label: 'Contract', value: BURNOUT.contractName },
  { label: 'Format', value: 'Open edition, now closed' },
  { label: 'Drop', value: 'Two-part · Burn One.. Redeem One' },
  { label: 'Window', value: BURNOUT.windowLabel },
  { label: 'Supply', value: 'Unlimited within window' },
  { label: 'Mint Platform', value: 'Manifold' },
  { label: 'Art', value: 'Hand Painted on Digital Canvas by Nikxname' },
];

const QUESTIONS: { q: string; a: string }[] = [
  {
    q: 'What is an open edition?',
    a: 'There was no fixed number. Everyone who collected during the window received one.. then it closed, and no more can ever be minted.',
  },
  {
    q: 'What is an ERC-1155 edition?',
    a: 'Every copy is the same work. No edition numbers, no better or worse copy.. just Burnout.',
  },
  {
    q: 'Why Manifold?',
    a: "The contract is mine.. Manifold provides the mint page and checkout. Their fee keeps it running.\nYou sign on Manifold's own page, where your wallet knows exactly where it is.",
  },
  {
    q: 'What does burning do?',
    a: "Burning destroys one Burnout forever and mints one Afterglow to your wallet, on the same contract, in the same transaction. It cannot be undone. It doesn\u2019t touch anything else in your wallet, and you never have to burn.. don't burn, and it stays Burnout forever. The first burn asks for a one-time approval for Manifold\u2019s Burn Redeem extension on this collection only.",
  },
  {
    q: 'Do I need to burn right away?',
    a: 'No. You never have to burn. If you ever choose to, Burn One.. Redeem One is on Manifold.',
  },
  {
    q: 'Is this part of A Familiar Burn?',
    a: 'No. Burnout is a Side Note by Nikxname, on its own contract.. now closed.',
  },
  {
    q: 'I made a mistake / something looks wrong.',
    a: 'Write to us. A real person reads every note.',
  },
];

const HANG_WIDTHS = [480, 800, 1200, 1600, 2000];
const NOTE_SIZES = '(max-width: 820px) 100vw, 572px';

function hangSrcSet(url: string, masterW: number) {
  const parts = HANG_WIDTHS.filter((w) => w < masterW).map(
    (w) => `/cdn-cgi/image/width=${w},quality=80,format=auto,fit=scale-down${url} ${w}w`,
  );
  parts.push(`${url} ${masterW}w`);
  return parts.join(', ');
}

const BURNOUT_HANG = hangFor('side-notes-1');
const AFTERGLOW_HANG = hangFor('side-notes-2');

const CLAIM_RPCS = ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org'];
const CLAIM_CALL = {
  to: '0x26bbea7803dcac346d5f5f135b57cf2c752a02be',
  data: '0x0f79ab3900000000000000000000000042db40afb8ec151a053d304a433b0da99d93278600000000000000000000000000000000000000000000000000000000cfef90f0',
};

function decodeClaim(result: string): { minted: number; end: number } | null {
  if (!result.startsWith('0x') || result.length < 2 + 64 * 6) return null;
  const minted = parseInt(result.slice(2 + 64, 2 + 128), 16);
  const end = parseInt(result.slice(2 + 64 * 5, 2 + 64 * 6), 16);
  if (!Number.isFinite(minted) || !Number.isFinite(end)) return null;
  return { minted, end };
}

async function readClaim(signal: AbortSignal): Promise<{ minted: number; end: number }> {
  for (const rpc of CLAIM_RPCS) {
    try {
      const res = await fetch(rpc, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'eth_call',
          params: [CLAIM_CALL, 'latest'],
        }),
        signal,
      });
      const json = (await res.json()) as { result?: string };
      const decoded = decodeClaim(json.result || '');
      if (decoded) return decoded;
    } catch (err) {
      if (signal.aborted) throw err;
    }
  }
  throw new Error('claim');
}

function NoteFrame({
  work,
  hang,
  alt,
  onOpen,
}: {
  work: ExploreWork;
  hang: { url: string; w: number; h: number; small: boolean } | null;
  alt: string;
  onOpen: (work: ExploreWork) => void;
}) {
  if (!work || !hang || hang.small) return null;
  return (
    <figure className="bo-note">
      <button
        type="button"
        className="sn-frame ex-arrange-frame"
        onClick={() => onOpen(work)}
        aria-label={`Observe ${work.title}`}
      >
        <span className="ex-arrange-mat">
          <img
            src={hang.url}
            srcSet={hangSrcSet(hang.url, hang.w)}
            sizes={NOTE_SIZES}
            width={hang.w}
            height={hang.h}
            alt={alt}
          />
        </span>
      </button>
      <figcaption className="bo-note-cap">
        <p>{work.title}</p>
        <button type="button" onClick={() => onOpen(work)}>
          Observe ›
        </button>
      </figcaption>
    </figure>
  );
}

function NoteWall({
  burnout,
  afterglow,
  onOpen,
}: {
  burnout: ExploreWork | null;
  afterglow: ExploreWork | null;
  onOpen: (work: ExploreWork) => void;
}) {
  if (!burnout && !afterglow) return null;
  return (
    <section className="sn-wall bo-notes-wall" aria-label="Burnout and Afterglow">
      <i className="sn-lamp" aria-hidden="true" />
      <div className="bo-notes">
        {burnout ? (
          <NoteFrame work={burnout} hang={BURNOUT_HANG} alt={CANVAS_ALT} onOpen={onOpen} />
        ) : null}
        {afterglow ? (
          <NoteFrame
            work={afterglow}
            hang={AFTERGLOW_HANG}
            alt="Afterglow, from Side Notes, by Nikxname"
            onOpen={onOpen}
          />
        ) : null}
      </div>
    </section>
  );
}

const PAGE_TITLE = 'Burnout · Side Notes · Nikxname';
const PAGE_DESC = 'Even the MUSE needs a break.. Burnout, an open edition by Nikxname. Now closed.';
const OG_IMAGE = 'https://explore.nikxart.xyz/burnout/share.jpg';

export default function BurnoutPage() {
  const [dark, setDark] = useState(false);
  const [collected, setCollected] = useState<number | null>(null);
  const [countSwap, setCountSwap] = useState(false);
  const collectedRef = useRef<number | null>(null);
  const [selected, setSelected] = useState<ExploreWork | null>(null);
  const [subject, setSubject] = useState('');
  const [sending, setSending] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const explorerUrl = burnoutHttpUrl(BURNOUT.explorerUrl);
  const notes = useMemo(
    () => withAfterglowForce(true, () => getWorksBySeries('side-notes')),
    [],
  );
  const burnout = notes.find((work) => work.id === 'side-notes-1') ?? null;
  const afterglow = notes.find((work) => work.id === 'side-notes-2') ?? null;
  const noteWorks = [burnout, afterglow].filter((work): work is ExploreWork => Boolean(work));

  useEffect(() => {
    const closed = Date.now() >= Date.parse(BURNOUT.closeTimeIso);
    let alive = true;
    let timer = 0;
    let swapTimer = 0;
    let stopped = false;
    let ctrl = new AbortController();

    const apply = (minted: number) => {
      if (!alive || minted <= 0) return;
      const prev = collectedRef.current;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (prev != null && prev !== minted && !reduce) {
        setCountSwap(true);
        window.clearTimeout(swapTimer);
        swapTimer = window.setTimeout(() => {
          if (!alive) return;
          collectedRef.current = minted;
          setCollected(minted);
          setCountSwap(false);
        }, 200);
        return;
      }
      collectedRef.current = minted;
      setCollected(minted);
      setCountSwap(false);
    };

    const pull = async () => {
      ctrl.abort();
      ctrl = new AbortController();
      try {
        const claim = await readClaim(ctrl.signal);
        if (claim.end * 1000 <= Date.now()) stopped = true;
        apply(claim.minted);
      } catch (err) {
        if ((err as { name?: string }).name === 'AbortError') return;
      }
    };

    const arm = () => {
      window.clearInterval(timer);
      if (closed || stopped) return;
      timer = window.setInterval(() => {
        if (document.hidden || stopped) return;
        void pull().then(() => {
          if (stopped) window.clearInterval(timer);
        });
      }, 60_000);
    };

    const onVis = () => {
      if (document.hidden || stopped || closed) return;
      void pull().then(() => {
        if (stopped) window.clearInterval(timer);
        else arm();
      });
    };

    void pull().then(() => {
      if (!alive || closed || stopped) return;
      arm();
    });
    document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      ctrl.abort();
      window.clearInterval(timer);
      window.clearTimeout(swapTimer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.add('bo-page');
    document.documentElement.classList.toggle('is-dark', dark);
    return () => {
      document.documentElement.classList.remove('bo-page', 'is-dark');
    };
  }, [dark]);

  const sendNote = async (event: FormEvent) => {
    event.preventDefault();
    const text = subject.trim();
    if (text.length < 2 || sending) return;
    setSending(true);
    try {
      await fetch('/api/desk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'patron', subject: `Burnout — ${text}` }),
      });
    } catch {
      /* The desk still opens with the subject. */
    }
    window.location.assign(`/atelier?panel=desk&subject=${encodeURIComponent(text)}`);
  };

  return (
    <>
      <Head>
        <title>{PAGE_TITLE}</title>
        <meta name="robots" content="index,follow" />
        <meta name="description" content={PAGE_DESC} key="description" />
        <link rel="canonical" href="https://explore.nikxart.xyz/burnout" />
        <meta property="og:type" content="website" key="og-type" />
        <meta property="og:url" content="https://explore.nikxart.xyz/burnout" key="og-url" />
        <meta property="og:title" content={PAGE_TITLE} key="og-title" />
        <meta property="og:description" content={PAGE_DESC} key="og-desc" />
        <meta property="og:image" content={OG_IMAGE} key="og-image" />
        <meta property="og:image:width" content="2400" key="og-image-w" />
        <meta property="og:image:height" content="891" key="og-image-h" />
        <meta property="og:image:type" content="image/jpeg" key="og-image-type" />
        <meta property="og:image:alt" content={CANVAS_ALT} key="og-image-alt" />
        <meta name="twitter:card" content="summary_large_image" key="twitter-card" />
        <meta name="twitter:title" content={PAGE_TITLE} key="twitter-title" />
        <meta name="twitter:description" content={PAGE_DESC} key="twitter-desc" />
        <meta name="twitter:image" content={OG_IMAGE} key="twitter-image" />
        {BURNOUT_HANG && !BURNOUT_HANG.small ? (
          <link
            rel="preload"
            as="image"
            href={BURNOUT_HANG.url}
            imageSrcSet={hangSrcSet(BURNOUT_HANG.url, BURNOUT_HANG.w)}
            imageSizes={NOTE_SIZES}
          />
        ) : null}
      </Head>

      <div className={`ex bo${dark ? ' is-dark' : ''}`}>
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
          <p className="ex-series-label">Side Notes by Nikxname</p>
          <h1 className="ex-series-title">Burnout</h1>
          <p className="ex-series-desc">Even the MUSE needs a break..</p>
        </section>

        <NoteWall
          burnout={burnout}
          afterglow={afterglow}
          onOpen={setSelected}
        />

        <section className="bo-story" id="story">
          <div className="bo-story-inner">
            <p>{STORY}</p>
            <p className="bo-sign">— Nikxname</p>
          </div>
        </section>

        <section className={`bo-details${detailsOpen ? '' : ' is-shut'}`} aria-label="Details">
          <button
            type="button"
            className="ex-share-trigger"
            aria-expanded={detailsOpen}
            onClick={() => setDetailsOpen((open) => !open)}
          >
            <span className="ex-share-trigger-line" />
            <span className="ex-share-trigger-inner">Details {detailsOpen ? '▾' : '▸'}</span>
            <span className="ex-share-trigger-line" />
          </button>
          {detailsOpen ? (
            <div className="bo-details-frame">
              <dl className="bo-facts">
                {FACTS.map((row) => (
                  <div key={row.label}>
                    <dt className="ex-series-label">{row.label}</dt>
                    <dd>{row.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}
        </section>

        <section className="bo-collect" id="collect">
          <div className="bo-card">
            <p className="bo-count is-on">
              {collected != null ? (
                <>
                  Burnout closed with{' '}
                  <span className={`bo-count-n${countSwap ? ' is-swap' : ''}`}>{collected}</span>{' '}
                  collected.. thank you.
                </>
              ) : (
                <>Burnout closed.. thank you.</>
              )}
            </p>
            {explorerUrl ? (
              <p className="bo-verify">
                <a href={explorerUrl} target="_blank" rel="noopener noreferrer">
                  Prefer to verify first? View the contract on Etherscan <span aria-hidden="true">↗</span>
                </a>
              </p>
            ) : null}
            <p className="bo-stay">Don&apos;t burn, and it stays Burnout forever.</p>
          </div>
        </section>

        <details className="ex-would-drawer">
          <summary>Questions</summary>
          <div className="bo-ask">
            <details>
              <summary>How to check it&apos;s real</summary>
              <p>
                {explorerUrl ? (
                  <a href={explorerUrl} target="_blank" rel="noopener noreferrer">
                    Open the contract on Etherscan
                  </a>
                ) : (
                  <>Open {BURNOUT.explorerUrl}</>
                )}
                . The contract name reads {BURNOUT.contractName}, and it was deployed by the same wallet
                that holds the other contracts. Match the address, {BURNOUT.contractAddress}, against the
                one in your wallet&apos;s transaction screen, character for character.
              </p>
            </details>
            {QUESTIONS.map((item) => (
              <details key={item.q}>
                <summary>{item.q}</summary>
                <p>
                  {item.a.split('\n').map((line, index) => (
                    <span key={line}>
                      {index > 0 ? <br /> : null}
                      {line}
                    </span>
                  ))}
                </p>
              </details>
            ))}
            <div className="bo-care">
              <p>
                Something unclear, before or after you burn? Leave a subject for the Desk, or reply to{' '}
                <a
                  href={X_PROFILE}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="@Nikxname on X, opens in a new tab"
                >
                  @Nikxname
                </a>{' '}
                on X.
              </p>
              <p>We never message first.</p>
              <form className="bo-note-form" onSubmit={(event) => void sendNote(event)}>
                <label className="ex-series-label" htmlFor="bo-subject">
                  Subject
                </label>
                <div className="bo-note-row">
                  <input
                    id="bo-subject"
                    name="subject"
                    value={subject}
                    onChange={(event) => setSubject(event.target.value)}
                    maxLength={160}
                    required
                    autoComplete="off"
                  />
                  <button type="submit" disabled={sending || subject.trim().length < 2}>
                    {sending ? 'Sending…' : 'Submit'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </details>

        <nav className="ex-collection-next" aria-label="Next collection">
          <a href="/a-familiar-burn">
            <span className="ex-collection-next-kicker">Next collection</span>
            <span className="ex-collection-next-name">A Familiar Burn</span>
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

      <WorkStage
        work={selected}
        works={noteWorks}
        onClose={() => setSelected(null)}
        onNavigate={setSelected}
      />
    </>
  );
}
