import { useEffect, useRef, useState, type FormEvent } from 'react';
import Head from 'next/head';
import { X_PROFILE } from '../config/catalog';
import { CollectorFold } from '../components/CollectorFold';
import { ThemeGlyph } from '../components/Marks';
import { SiteBanner } from '../components/SiteBanner';

const COPY = 'For galleries, curators, press, and private inquiries.. write directly.';
const RECEIVED = 'Received.. Nik will write back himself.';
const FAILED = 'Could not send just now.. please try again later.';
const ALLOWED_ERRORS = new Set([
  'Please check the required fields.',
  'Please wait a moment before sending again.',
  FAILED,
]);

function workFromUrl(): string {
  const raw = new URLSearchParams(window.location.search).get('work');
  if (!raw) return '';
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 200);
}

export default function InquiriesPage() {
  const [dark, setDark] = useState(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [note, setNote] = useState('');
  const [website, setWebsite] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const mountedAt = useRef<number | null>(null);
  if (typeof window !== 'undefined' && mountedAt.current == null) {
    mountedAt.current = performance.now();
  }

  useEffect(() => {
    setSubject(workFromUrl());
  }, []);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setError('');
    const started = mountedAt.current ?? performance.now();
    try {
      const res = await fetch('/api/inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          email,
          subject,
          note,
          website,
          elapsedMs: Math.round(performance.now() - started),
        }),
      });
      let data: { ok?: boolean; error?: string } = {};
      try {
        data = (await res.json()) as { ok?: boolean; error?: string };
      } catch {
        data = {};
      }
      if (!res.ok || !data.ok) {
        const message = typeof data.error === 'string' && ALLOWED_ERRORS.has(data.error) ? data.error : FAILED;
        setError(message);
        setSending(false);
        return;
      }
      setSent(true);
    } catch {
      setError(FAILED);
      setSending(false);
    }
  };

  return (
    <>
      <Head>
        <title>Inquiries · Nikxname</title>
        <meta name="description" content={COPY} key="description" />
        <meta name="robots" content="index,follow" />
        <link rel="canonical" href="https://explore.nikxart.xyz/inquiries" />
        <meta property="og:title" content="Inquiries · Nikxname" key="og-title" />
        <meta property="og:description" content={COPY} key="og-desc" />
        <meta property="og:url" content="https://explore.nikxart.xyz/inquiries" key="og-url" />
        <meta name="twitter:title" content="Inquiries · Nikxname" key="twitter-title" />
        <meta name="twitter:description" content={COPY} key="twitter-desc" />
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
              <a className="ex-nav-link" href="/who">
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

        <section className="ex-inquiry" aria-labelledby="inquiry-title">
          <h1 className="ex-world-title" id="inquiry-title">
            Inquiries
          </h1>
          <p className="ex-world-lead">{COPY}</p>
          {sent ? (
            <p className="ex-inquiry-status" role="status">
              {RECEIVED}
            </p>
          ) : (
            <form className="ex-inquiry-form" onSubmit={(event) => void onSubmit(event)}>
              <label className="ex-inquiry-field" htmlFor="inquiry-name">
                <span>Name</span>
                <input
                  id="inquiry-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  maxLength={120}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <label className="ex-inquiry-field" htmlFor="inquiry-email">
                <span>Email</span>
                <input
                  id="inquiry-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  maxLength={200}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <label className="ex-inquiry-field" htmlFor="inquiry-subject">
                <span>Subject or work (optional)</span>
                <input
                  id="inquiry-subject"
                  name="subject"
                  type="text"
                  maxLength={200}
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                />
              </label>
              <label className="ex-inquiry-field" htmlFor="inquiry-note">
                <span>Note</span>
                <textarea
                  id="inquiry-note"
                  name="note"
                  rows={6}
                  maxLength={4000}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Tab' || event.shiftKey) return;
                    const send = event.currentTarget.form?.querySelector('button.ex-inquiry-send');
                    if (!(send instanceof HTMLButtonElement)) return;
                    event.preventDefault();
                    send.focus();
                  }}
                />
              </label>
              <button className="ex-inquiry-send" type="submit" disabled={sending}>
                {sending ? 'Sending..' : 'Send'}
              </button>
              {error ? (
                <p className="ex-inquiry-alert" role="alert">
                  {error}
                </p>
              ) : null}
              <p className="ex-inquiry-hand">Every note is read by hand.</p>
              <div className="ex-inquiry-trap" aria-hidden="true">
                <label htmlFor="inquiry-website">
                  Website
                  <input
                    id="inquiry-website"
                    name="website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(event) => setWebsite(event.target.value)}
                  />
                </label>
              </div>
            </form>
          )}
        </section>

        <footer className="ex-footer">
          <span className="ex-footer-copy">© 2026 Nikxname · Inquiries</span>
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
            <a href="/inquiries" aria-current="page">
              Inquiries
            </a>
            <CollectorFold />
          </div>
        </footer>
      </div>
    </>
  );
}
