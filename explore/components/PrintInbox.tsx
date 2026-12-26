import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ExploreWork } from '../config/catalog';
import { catalogueThumbUrl } from '../lib/mediaUrl';
import { cleanContact, shortWallet } from '../lib/printRoom';

type InboxRow = {
  key: string;
  address?: string;
  contract?: string;
  tokenId?: string | number;
  workTitle?: string;
  note?: string;
  contactType?: string;
  contact?: string;
  receivedAt?: string;
  status?: string;
};

type MarketItem = {
  id: string;
  kind?: string;
  source?: string;
  title?: string;
  thumb?: string;
  price?: string;
  currency?: string;
  wallet?: string;
  at?: string;
  href?: string;
  isNew?: boolean;
};

function marketKind(item: MarketItem): string {
  const kind = item.kind === 'offer' ? 'Offer' : 'Sale';
  const source = item.source === 'marche' ? 'Marché' : 'OpenSea';
  return `${kind} · ${source}`;
}

function seaHref(href: string | undefined): string {
  if (!href || !href.startsWith('https://opensea.io/item/')) return '';
  return href;
}

function statusLabel(status: string | undefined): string {
  if (!status || status === 'pending' || status === 'new') return 'new';
  return status;
}

function findWork(works: ExploreWork[], contract: string | undefined, tokenId: string | number | undefined): ExploreWork | undefined {
  if (!contract || tokenId == null) return undefined;
  const addr = contract.toLowerCase();
  let n: number;
  try {
    n = Number(BigInt(tokenId));
  } catch {
    return undefined;
  }
  return works.find((work) => {
    if ((work.contractAddress || '').toLowerCase() !== addr) return false;
    if (work.tokenId === n) return true;
    return Array.isArray(work.tokenIds) && work.tokenIds.includes(n);
  });
}

function contactLink(type: string | undefined, value: string | undefined): { href: string; text: string } | null {
  const cleaned = cleanContact(type, value);
  if (!cleaned) return null;
  if (cleaned.contactType === 'email') {
    if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(cleaned.contact)) return null;
    return { href: `mailto:${cleaned.contact}`, text: cleaned.contact };
  }
  return { href: `https://x.com/${cleaned.contact}`, text: `@${cleaned.contact}` };
}

function receivedLabel(iso: string | undefined): string {
  if (!iso) return '';
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return '';
  return new Date(at).toLocaleString();
}

type InquiryItem = {
  id: string;
  name?: string;
  email?: string;
  subject?: string;
  note?: string;
  createdAt?: string;
  isNew?: boolean;
};

function inquiryEmail(value: string | undefined): string {
  const email = (value || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return '';
  return email;
}

export function PrintInbox({ works, slot }: { works: ExploreWork[]; slot: HTMLElement | null }) {
  const [rows, setRows] = useState<InboxRow[] | null>(null);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'requests' | 'market' | 'inquiries'>('requests');
  const [market, setMarket] = useState<MarketItem[] | null>(null);
  const [marketNew, setMarketNew] = useState(0);
  const [marketError, setMarketError] = useState(false);
  const [inquiries, setInquiries] = useState<InquiryItem[] | null>(null);
  const [inquiryNew, setInquiryNew] = useState(0);
  const [inquiryError, setInquiryError] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef(false);
  const readSent = useRef(new Set<string>());
  const seenGen = useRef(0);
  const loadGen = useRef(0);
  const inquirySeen = useRef(0);
  const inquiryLoad = useRef(0);

  const markRead = (list: InboxRow[]) => {
    if (!openRef.current) return;
    const path = location.pathname;
    for (const row of list) {
      if (row.status !== 'new' && row.status !== 'pending') continue;
      if (readSent.current.has(row.key)) continue;
      readSent.current.add(row.key);
      void fetch('/api/print-inbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Field-Path': path },
        body: JSON.stringify({ key: row.key, status: 'read' }),
      })
        .then((res) => {
          if (!res.ok) throw new Error('read');
          setRows((prev) =>
            prev?.map((item) =>
              item.key === row.key && (item.status === 'new' || item.status === 'pending')
                ? { ...item, status: 'read' }
                : item,
            ) || prev,
          );
        })
        .catch(() => {
          readSent.current.delete(row.key);
        });
    }
  };

  useEffect(() => {
    let stop = false;
    const load = () => {
      const path = location.pathname;
      void fetch('/api/print-inbox', { headers: { 'X-Field-Path': path }, cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error('inbox'))))
        .then((data: { ok?: boolean; requests?: InboxRow[] }) => {
          if (stop || !data?.ok || !Array.isArray(data.requests)) return;
          const next = [...data.requests].sort((a, b) =>
            String(b.receivedAt || '').localeCompare(String(a.receivedAt || '')),
          );
          setRows(next);
          markRead(next);
        })
        .catch(() => {
          if (!stop) setRows((prev) => prev);
        });
    };
    const loadMarket = () => {
      const path = location.pathname;
      const gen = ++loadGen.current;
      const seenAtStart = seenGen.current;
      void fetch('/api/field-market', { headers: { 'X-Field-Path': path }, cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error('market'))))
        .then((data: { ok?: boolean; items?: MarketItem[]; newCount?: number }) => {
          if (stop || gen !== loadGen.current) return;
          if (!data?.ok || !Array.isArray(data.items)) {
            setMarketError(true);
            return;
          }
          const opened = seenGen.current !== seenAtStart;
          setMarket(data.items);
          setMarketError(false);
          if (!opened) setMarketNew(typeof data.newCount === 'number' ? data.newCount : 0);
        })
        .catch(() => {
          if (!stop && gen === loadGen.current) setMarketError(true);
        });
    };
    const loadInquiries = () => {
      const path = location.pathname;
      const gen = ++inquiryLoad.current;
      const seenAtStart = inquirySeen.current;
      void fetch('/api/field-inquiries', { headers: { 'X-Field-Path': path }, cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error('inquiries'))))
        .then((data: { ok?: boolean; items?: InquiryItem[]; newCount?: number }) => {
          if (stop || gen !== inquiryLoad.current) return;
          if (!data?.ok || !Array.isArray(data.items)) {
            setInquiryError(true);
            return;
          }
          const opened = inquirySeen.current !== seenAtStart;
          setInquiries(data.items);
          setInquiryError(false);
          if (!opened) setInquiryNew(typeof data.newCount === 'number' ? data.newCount : 0);
        })
        .catch(() => {
          if (!stop && gen === inquiryLoad.current) setInquiryError(true);
        });
    };
    load();
    loadMarket();
    loadInquiries();
    const onFocus = () => {
      load();
      loadMarket();
      loadInquiries();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      stop = true;
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      openRef.current = false;
      setOpen(false);
      setConfirming(null);
      buttonRef.current?.focus();
    };
    document.addEventListener('keydown', onKey, true);
    const onFs = () => {
      if (document.fullscreenElement) return;
      openRef.current = false;
      setOpen(false);
      setTab('requests');
      setConfirming(null);
      buttonRef.current?.focus();
    };
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('webkitfullscreenchange', onFs);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('fullscreenchange', onFs);
      document.removeEventListener('webkitfullscreenchange', onFs);
    };
  }, [open]);

  const fresh = (rows || []).filter((row) => row.status === 'new' || row.status === 'pending').length;
  const badge = fresh + marketNew + inquiryNew;

  const openPanel = () => {
    openRef.current = true;
    setTab('requests');
    setOpen(true);
    if (rows) markRead(rows);
  };

  const closePanel = () => {
    openRef.current = false;
    setOpen(false);
    setTab('requests');
    setConfirming(null);
    buttonRef.current?.focus();
  };

  const openMarket = () => {
    setTab('market');
    seenGen.current += 1;
    setMarketNew(0);
    void fetch('/api/field-market', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Field-Path': location.pathname },
      body: JSON.stringify({ seen: true }),
    }).catch(() => {
      /* The list stays. The next open can mark it seen. */
    });
  };

  const openInquiries = () => {
    setTab('inquiries');
    inquirySeen.current += 1;
    setInquiryNew(0);
    void fetch('/api/field-inquiries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Field-Path': location.pathname },
      body: JSON.stringify({ seen: true }),
    }).catch(() => {
      /* The list stays. The next open can mark it seen. */
    });
  };

  const setStatus = async (key: string, status: 'replied' | 'declined' | 'printed') => {
    setBusyKey(key);
    try {
      const res = await fetch('/api/print-inbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Field-Path': location.pathname },
        body: JSON.stringify({ key, status }),
      });
      const data = (await res.json()) as { ok?: boolean };
      if (!data.ok) return;
      setRows((prev) => prev?.map((item) => (item.key === key ? { ...item, status } : item)) || prev);
      setConfirming(null);
    } catch {
      /* The row stays as it was. */
    } finally {
      setBusyKey(null);
    }
  };

  const mailButton = (
    <button
      ref={buttonRef}
      type="button"
      className="ex-print-mail"
      aria-label="Requests"
      onClick={openPanel}
    >
      <svg viewBox="0 0 12 12" fill="none" aria-hidden="true">
        <rect x="1.25" y="2.5" width="9.5" height="7" rx="0.6" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M1.5 3.1 6 6.6l4.5-3.5" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {badge > 0 ? <span className="ex-print-badge">{badge}</span> : null}
    </button>
  );

  const fullscreenHost = slot?.closest('.ex-arrange') ?? null;
  const dialog = (
        <div className="ex-observe-room" role="dialog" aria-modal="true" aria-label="Requests">
          <header>
            <div className="ex-print-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                className={tab === 'requests' ? 'ex-print-tab is-on' : 'ex-print-tab'}
                aria-selected={tab === 'requests'}
                onClick={() => setTab('requests')}
              >
                Requests
              </button>
              <button
                type="button"
                role="tab"
                className={tab === 'market' ? 'ex-print-tab is-on' : 'ex-print-tab'}
                aria-selected={tab === 'market'}
                onClick={openMarket}
              >
                Market
              </button>
              <button
                type="button"
                role="tab"
                className={tab === 'inquiries' ? 'ex-print-tab is-on' : 'ex-print-tab'}
                aria-selected={tab === 'inquiries'}
                onClick={openInquiries}
              >
                Inquiries
              </button>
            </div>
            <button
              ref={closeRef}
              type="button"
              className="ex-theatre-btn icon ghost ex-print-hit"
              onClick={closePanel}
              aria-label="Close"
            >
              ✕
            </button>
          </header>
          {tab === 'market' ? (
          <div className="ex-print-list">
            {marketError ? <p className="ex-theatre-statement-body">Market could not be read just now.</p> : null}
            {!marketError && market && market.length === 0 ? (
              <p className="ex-theatre-statement-body">No sales or offers yet.</p>
            ) : null}
            {!marketError && market?.map((item) => {
              const thumb = item.thumb ? catalogueThumbUrl(item.thumb, 160) : '';
              const href = seaHref(item.href);
              const price = [item.price, item.currency].filter(Boolean).join(' ');
              return (
                <article className="ex-print-row" key={item.id}>
                  <div className="ex-print-work">
                    {thumb ? <img className="ex-print-still" src={thumb} alt="" /> : null}
                    <h2 className="ex-theatre-panel-title">{item.title || 'Work'}</h2>
                  </div>
                  <p className="ex-theatre-panel-meta-line">
                    {marketKind(item)}
                    {item.isNew ? ' · New' : ''}
                  </p>
                  {price ? <p className="ex-theatre-panel-meta-line">{price}</p> : null}
                  {item.wallet ? <p className="ex-theatre-panel-meta-line">{shortWallet(item.wallet)}</p> : null}
                  <p className="ex-theatre-panel-meta-line">{receivedLabel(item.at)}</p>
                  {href ? (
                    <p className="ex-theatre-statement-body">
                      <a href={href} target="_blank" rel="noopener noreferrer">
                        View on OpenSea
                      </a>
                    </p>
                  ) : null}
                </article>
              );
            })}
          </div>
          ) : tab === 'inquiries' ? (
          <div className="ex-print-list">
            {inquiryError ? <p className="ex-theatre-statement-body">Inquiries could not be read just now.</p> : null}
            {!inquiryError && inquiries && inquiries.length === 0 ? (
              <p className="ex-theatre-statement-body">No inquiries yet.</p>
            ) : null}
            {!inquiryError && inquiries?.map((item) => {
              const email = inquiryEmail(item.email);
              return (
                <article className="ex-print-row" key={item.id}>
                  <h2 className="ex-theatre-panel-title">{item.name || ''}</h2>
                  {item.subject ? <p className="ex-theatre-panel-meta-line">{item.subject}</p> : null}
                  {email ? (
                    <p className="ex-theatre-panel-meta-line">
                      <a href={`mailto:${email}`}>{email}</a>
                    </p>
                  ) : null}
                  <p className="ex-theatre-panel-meta-line">
                    {receivedLabel(item.createdAt)}
                    {item.isNew ? ' · New' : ''}
                  </p>
                  <p className="ex-print-note">{item.note || ''}</p>
                </article>
              );
            })}
          </div>
          ) : (
          <div className="ex-print-list">
            {rows && rows.length === 0 ? <p className="ex-theatre-statement-body">No requests yet.</p> : null}
            {rows?.map((row) => {
              const work = findWork(works, row.contract, row.tokenId);
              const thumb = work ? catalogueThumbUrl(work.coverUrl || work.originCoverUrl, 160) : '';
              const link = contactLink(row.contactType, row.contact);
              const label = statusLabel(row.status);
              return (
                <article className="ex-print-row" key={row.key}>
                  <div className="ex-print-work">
                    {thumb ? <img className="ex-print-still" src={thumb} alt="" /> : null}
                    <h2 className="ex-theatre-panel-title">{row.workTitle || work?.title || 'Work'}</h2>
                  </div>
                  <p className="ex-theatre-panel-meta-line">{row.address ? shortWallet(row.address) : ''}</p>
                  <p className="ex-theatre-statement-body">
                    {row.contactType === 'x' ? 'X' : 'Email'}
                    {' · '}
                    {link ? (
                      <a href={link.href} target="_blank" rel="noopener noreferrer">
                        {link.text}
                      </a>
                    ) : (
                      row.contact || ''
                    )}
                  </p>
                  {row.note ? <p className="ex-print-note">{row.note}</p> : null}
                  <p className="ex-theatre-panel-meta-line">
                    {receivedLabel(row.receivedAt)}
                    {label ? ` · ${label}` : ''}
                  </p>
                  {confirming === row.key ? (
                    <div className="ex-print-actions">
                      <p className="ex-theatre-statement-body">Mark as printed? This closes the work for everyone.</p>
                      <button
                        type="button"
                        className="ex-theatre-btn ex-print-hit"
                        disabled={busyKey === row.key}
                        onClick={() => void setStatus(row.key, 'printed')}
                      >
                        Yes, printed
                      </button>
                      <button
                        type="button"
                        className="ex-theatre-btn ghost ex-print-hit"
                        onClick={() => setConfirming(null)}
                      >
                        Not yet
                      </button>
                    </div>
                  ) : (
                    <div className="ex-print-actions">
                      <button
                        type="button"
                        className="ex-theatre-btn ex-print-hit"
                        disabled={busyKey === row.key}
                        onClick={() => void setStatus(row.key, 'replied')}
                      >
                        Replied
                      </button>
                      <button
                        type="button"
                        className="ex-theatre-btn ex-print-hit"
                        disabled={busyKey === row.key}
                        onClick={() => void setStatus(row.key, 'declined')}
                      >
                        Declined
                      </button>
                      <button
                        type="button"
                        className="ex-theatre-btn ex-print-hit"
                        disabled={busyKey === row.key}
                        onClick={() => setConfirming(row.key)}
                      >
                        Mark as printed
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
          )}
        </div>
  );

  return (
    <>
      {slot ? createPortal(mailButton, slot) : null}
      {open ? (fullscreenHost ? createPortal(dialog, fullscreenHost) : dialog) : null}
    </>
  );
}
