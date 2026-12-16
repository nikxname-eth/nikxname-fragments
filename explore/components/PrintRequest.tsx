import { useEffect, useRef, useState } from 'react';
import type { ExploreWork } from '../config/catalog';
import { catalogueThumbUrl } from '../lib/mediaUrl';
import { buildPrintMessage, cleanContact, cleanNote } from '../lib/printRoom';

export type PrintRequestOffer = {
  address: string;
  contract: string;
  tokenId: string;
};

type Props = {
  work: ExploreWork;
  request: PrintRequestOffer;
  onClose: () => void;
};

function hexMessage(message: string): string {
  return (
    '0x' +
    Array.from(new TextEncoder().encode(message))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function PrintSheet({ work, request, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const live = useRef(true);
  const [note, setNote] = useState('');
  const [channel, setChannel] = useState<'email' | 'x'>('email');
  const [contact, setContact] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const cover = catalogueThumbUrl(work.coverUrl || work.originCoverUrl, 240);

  useEffect(() => {
    live.current = true;
    closeRef.current?.focus();
    return () => {
      live.current = false;
    };
  }, []);

  const send = async () => {
    if (busy || done) return;
    setError('');
    const cleanedNote = cleanNote(note);
    const cleaned = cleanContact(channel, contact);
    if (cleanedNote == null || !cleaned) {
      setError('The request is not valid.');
      return;
    }
    const eth = (
      window as unknown as {
        ethereum?: { request: (a: { method: string; params: string[] }) => Promise<string> };
      }
    ).ethereum;
    if (!eth) {
      setError('Open this page in a wallet browser to request a print.');
      return;
    }
    const issuedAt = new Date().toISOString();
    const nonce = crypto.randomUUID();
    const message = buildPrintMessage(request.address, request.contract, request.tokenId, issuedAt, nonce);
    let signature = '';
    try {
      signature = String(
        await eth.request({ method: 'personal_sign', params: [hexMessage(message), request.address] }),
      );
    } catch {
      if (live.current) setError('The signature was cancelled.');
      return;
    }
    if (!live.current) return;
    setBusy(true);
    try {
      const res = await fetch('/api/print-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          address: request.address,
          contract: request.contract,
          tokenId: request.tokenId,
          issuedAt,
          nonce,
          signature,
          note: cleanedNote,
          contactType: cleaned.contactType,
          contact: cleaned.contact,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!live.current) return;
      if (!data.ok) {
        setError(typeof data.error === 'string' && data.error ? data.error : 'The request is not valid.');
        return;
      }
      setDone(true);
    } catch {
      if (live.current) setError('The request could not be sent.');
    } finally {
      if (live.current) setBusy(false);
    }
  };

  return (
    <div className="ex-print-sheet" role="dialog" aria-modal="true" aria-labelledby="ex-print-title">
      <div className="ex-theatre-panel ex-print-letter">
        <div className="ex-theatre-panel-head">
          <p className="ex-theatre-panel-series">Print</p>
          <button
            ref={closeRef}
            type="button"
            className="ex-theatre-btn icon ghost ex-print-hit"
            onClick={onClose}
            aria-label="Close"
          >
            ✕
          </button>
        </div>
        {done ? (
          <p className="ex-theatre-statement-body">Received.. Nik will write to you himself.</p>
        ) : (
          <>
            <div className="ex-print-work">
              {cover ? <img className="ex-print-still" src={cover} alt="" /> : null}
              <h2 id="ex-print-title" className="ex-theatre-panel-title">
                {work.title}
              </h2>
            </div>
            <p className="ex-theatre-statement-body">Each work is printed once, ever.. any flawed print is destroyed.</p>
            <p className="ex-theatre-statement-body">Its certificate names the 1/1 it came from.</p>
            <label className="ex-maison-field">
              <textarea
                maxLength={1000}
                placeholder="A note for Nik.."
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
            <p className="ex-theatre-statement-label">Nik will reply by</p>
            <div className="ex-print-picks">
              <button
                type="button"
                className={`ex-theatre-btn ex-print-hit${channel === 'email' ? ' is-on' : ''}`}
                aria-pressed={channel === 'email'}
                onClick={() => {
                  setChannel('email');
                  setContact('');
                }}
              >
                Email
              </button>
              <button
                type="button"
                className={`ex-theatre-btn ex-print-hit${channel === 'x' ? ' is-on' : ''}`}
                aria-pressed={channel === 'x'}
                onClick={() => {
                  setChannel('x');
                  setContact('');
                }}
              >
                X
              </button>
            </div>
            <label className="ex-maison-field">
              {channel === 'email' ? (
                <input
                  type="email"
                  maxLength={253}
                  autoComplete="email"
                  aria-label="Email"
                  value={contact}
                  onChange={(event) => setContact(event.target.value)}
                />
              ) : (
                <input
                  type="text"
                  maxLength={16}
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-label="X handle"
                  value={contact}
                  onChange={(event) => setContact(event.target.value)}
                />
              )}
            </label>
            <p className="ex-theatre-statement-body">
              Your wallet will ask you to sign a short message, to show the work is yours. It isn&apos;t a transaction,
              and nothing is paid.
            </p>
            {error ? <p className="ex-theatre-panel-meta-line">{error}</p> : null}
            <div className="ex-print-picks">
              <button type="button" className="ex-theatre-btn ex-print-hit" onClick={() => void send()} disabled={busy}>
                Sign and send
              </button>
              <button type="button" className="ex-theatre-btn ghost ex-print-hit" onClick={onClose}>
                Not now
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
