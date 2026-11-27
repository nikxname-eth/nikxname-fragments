import { useEffect, useRef, useState } from 'react';

type Work = {
  title: string;
  image: string;
};

type Holder = {
  address: string;
  name: string;
  count: number;
  href: string;
  works?: Work[];
};

export function CollectorFold() {
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Holder[] | null>(null);
  const [quiet, setQuiet] = useState(false);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || root.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (!next || rows) return;
    void fetch('/api/collectors-wall')
      .then((r) => r.json())
      .then((data: { collectors?: Holder[] }) => {
        const list = data.collectors || [];
        setRows(list);
        setQuiet(list.length === 0);
      })
      .catch(() => setQuiet(true));
  };

  return (
    <div className={`ex-collectors${open ? ' is-open' : ''}`} ref={root}>
      <button type="button" className="ex-collectors-tab" aria-expanded={open} onClick={toggle}>
        Collectors
      </button>
      <a
        className="ex-collectors-door"
        href="/collectors"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Open the collectors room"
      >
        <svg width="9" height="9" viewBox="0 0 12 12" aria-hidden="true">
          <path
            d="M3.2 8.8L8.8 3.2M5.2 3.2H8.8V6.8"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </a>
      {open ? (
        <div className="ex-collectors-wall" aria-label="Collectors holding Nikxname work">
          {rows === null && !quiet ? <p>Gathering the holders.</p> : null}
          {quiet ? <p>The holder list is quiet just now.</p> : null}
          {rows && rows.length > 0 ? (
            <div className="ex-collectors-rail">
              {rows.map((row) => {
                const works = row.works || [];
                return (
                  <a
                    key={row.address}
                    className="ex-collector"
                    href={row.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`${row.name} · ${row.count}`}
                  >
                    <span className="ex-collector-name">{row.name}</span>
                    <span className="ex-collector-stack">
                      {works.map((work) => (
                        <img
                          key={work.image}
                          src={work.image}
                          alt=""
                          title={work.title}
                          onError={(event) => event.currentTarget.remove()}
                        />
                      ))}
                    </span>
                  </a>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
