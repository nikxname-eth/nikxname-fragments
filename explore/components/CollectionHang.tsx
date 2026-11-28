import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { ExploreWork, SeriesId } from '../config/catalog';
import { imageAlt } from '../lib/content';
import { hangFor } from '../lib/hang';
import { catalogueThumbUrl } from '../lib/mediaUrl';
import { getFeatureCacheItems } from '../lib/previews';
import { WorkCard } from './WorkCard';

const HANG_WIDTHS = [480, 800, 1200, 1600, 2000];
const FRAME_SIZES = '(max-width: 1023px) 100vw, 820px';
const PEARLS_SIZES = 'min(72vw, 420px)';

function hangSrcSet(url: string, masterW: number) {
  const parts = HANG_WIDTHS.filter((w) => w < masterW).map(
    (w) => `/cdn-cgi/image/width=${w},quality=80,format=auto,fit=scale-down${url} ${w}w`,
  );
  parts.push(`${url} ${masterW}w`);
  return parts.join(', ');
}

function tileSizes(mobile: boolean, ar: number, sum: number) {
  const frac = ar / sum;
  const n = Number.isFinite(frac) && frac > 0 ? String(Math.round(frac * 1e6) / 1e6) : '1';
  return mobile
    ? `calc((100vw - 32px) * ${n})`
    : `calc(min(100vw - 130px, 1022px) * ${n})`;
}

const HANG_IDS = ['for-you', 'for-her', 'life-impressions'] as const;
type HangId = (typeof HANG_IDS)[number];

const KEY: Record<HangId, 'foryou' | 'her' | 'li'> = {
  'for-you': 'foryou',
  'for-her': 'her',
  'life-impressions': 'li',
};

const YOU_WIDE = new Set([1, 4, 8, 9, 11, 12, 13]);
const LI_PATTERN = 'PLLPLPLPPPLPPPPLLSPLSLSPLPSPSLSPLSSPSPSLSPSLPSLPSPSLSLPS';
const LI_HERO = new Set([11, 25, 33, 47]);
const LI_DECADE = [1, 10, 20, 30, 40, 50];

const YOU_WIDE_ROWS: RowSpec[] = [
  { ns: [2, 3, 4], mods: [] },
  { ns: [5, 6, 7, 8], mods: [] },
  { ns: [9, 10, 11], mods: [] },
];
const YOU_MOBILE_ROWS: RowSpec[] = [
  { ns: [2, 3], mods: ['exh-row--of3'] },
  { ns: [4], mods: ['exh-row--free'] },
  { ns: [5, 6, 7], mods: ['exh-row--free'] },
  { ns: [8], mods: ['exh-row--free'] },
  { ns: [9], mods: ['exh-row--free'] },
  { ns: [10, 11], mods: ['exh-row--free'] },
];
const HER_ROWS: RowSpec[] = [
  { ns: [1, 2, 3], mods: ['exh-row--free'] },
  { ns: [4, 5], mods: ['exh-row--of3'] },
];
const HER_MOBILE_ROWS: RowSpec[] = [
  { ns: [1, 2], mods: [] },
  { ns: [3, 4], mods: [] },
  { ns: [5], mods: [] },
];
const LI_WIDE_ROWS: RowSpec[] = [
  { ns: [1, 2], mods: ['exh-row--free'] },
  { ns: [3, 4, 5], mods: [] },
  { ns: [6, 7, 8, 9, 10], mods: [] },
  { ns: [11], mods: ['exh-row--free', 'exh-row--hero'] },
  { ns: [12, 13, 14, 15, 16], mods: [] },
  { ns: [17, 18], mods: [] },
  { ns: [19, 20, 21], mods: [] },
  { ns: [22, 23, 24], mods: [] },
  { ns: [25], mods: ['exh-row--free', 'exh-row--hero'] },
  { ns: [26, 27, 28, 29], mods: [] },
  { ns: [30, 31, 32], mods: [] },
  { ns: [33], mods: ['exh-row--free', 'exh-row--hero'] },
  { ns: [34, 35, 36, 37], mods: [] },
  { ns: [38, 39, 40], mods: [] },
  { ns: [41, 42, 43], mods: [] },
  { ns: [44, 45, 46], mods: [] },
  { ns: [47], mods: ['exh-row--free', 'exh-row--hero'] },
  { ns: [48, 49, 50, 51], mods: [] },
  { ns: [52, 53, 54], mods: [] },
  { ns: [55, 56], mods: ['exh-row--close'] },
];

type RowSpec = { ns: number[]; mods: string[] };

type Props = {
  seriesId: HangId;
  works: ExploreWork[];
  activeId?: string;
  onSelect: (work: ExploreWork) => void;
};

export function isCollectionHang(id: SeriesId | string): id is HangId {
  return (HANG_IDS as readonly string[]).includes(id);
}

function nn(n: number) {
  return String(n).padStart(2, '0');
}

function workNo(work: ExploreWork) {
  const match = work.id.match(/(\d+)$/);
  return match ? Number(match[1]) : 0;
}

function ratioFor(seriesId: HangId, n: number) {
  if (seriesId === 'for-her') return 3 / 4;
  if (seriesId === 'for-you') return YOU_WIDE.has(n) ? 16 / 9 : 3 / 4;
  const kind = LI_PATTERN[n - 1];
  if (kind === 'P') return 9 / 16;
  if (kind === 'L') return 420 / 236;
  return 1;
}

function lifeMobileRows(): RowSpec[] {
  const rows: RowSpec[] = [{ ns: [1], mods: ['exh-row--lead'] }];
  let pending: number[] = [];
  const flush = (mods: string[]) => {
    if (!pending.length) return;
    rows.push({ ns: pending, mods });
    pending = [];
  };
  for (let n = 2; n <= 54; n++) {
    if (LI_PATTERN[n - 1] === 'L') {
      flush(pending.length === 1 ? ['exh-row--half'] : ['exh-row--free']);
      rows.push({
        ns: [n],
        mods: LI_HERO.has(n) ? ['exh-row--free', 'exh-row--hero'] : ['exh-row--free'],
      });
    } else {
      pending.push(n);
      if (pending.length === 2) flush(['exh-row--free']);
    }
  }
  flush(pending.length === 1 ? ['exh-row--half'] : ['exh-row--free']);
  rows.push({ ns: [55, 56], mods: ['exh-row--free'] });
  return rows;
}

function byTitle(works: ExploreWork[], title: string) {
  const key = title.trim().toLowerCase();
  return works.find((work) => work.title.trim().toLowerCase() === key) ?? null;
}

function hangSrc(work: ExploreWork) {
  const known = getFeatureCacheItems().find(
    (item) => item.seriesId === work.seriesId && item.workId === work.id,
  );
  if (known?.featureUrl) return catalogueThumbUrl(known.featureUrl, 1400) || known.featureUrl;
  return catalogueThumbUrl(work.coverUrl, 420) || work.coverUrl || '';
}

function HangFrame({
  work,
  fw,
  ratio,
  sizes = FRAME_SIZES,
  onSelect,
}: {
  work: ExploreWork;
  fw?: string;
  ratio: number;
  sizes?: string;
  onSelect: (work: ExploreWork) => void;
}) {
  const preview = catalogueThumbUrl(work.coverUrl, 420) || work.coverUrl || '';
  const entry = hangFor(work);
  const sharp = entry && !entry.small ? entry : null;
  return (
    <div className="exh-hang" style={fw ? ({ ['--fw' as string]: fw } as CSSProperties) : undefined}>
      <button
        type="button"
        className="exh-frame"
        style={{ ['--ar' as string]: String(ratio) } as CSSProperties}
        aria-label={`Open ${work.title} in Theatre`}
        onClick={() => onSelect(work)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={hangSrc(work)}
          alt={imageAlt(work.id)}
          srcSet={sharp ? hangSrcSet(sharp.url, sharp.w) : undefined}
          sizes={sharp ? sizes : undefined}
          width={sharp ? sharp.w : undefined}
          height={sharp ? sharp.h : undefined}
          loading="lazy"
          decoding="async"
          onError={(e) => {
            const img = e.currentTarget;
            if (img.getAttribute('srcset')) {
              img.removeAttribute('srcset');
              img.removeAttribute('sizes');
              return;
            }
            if (preview && img.src !== preview) img.src = preview;
            else img.onerror = null;
          }}
        />
      </button>
    </div>
  );
}

function Plaque({ work, onSelect }: { work: ExploreWork; onSelect: (work: ExploreWork) => void }) {
  return (
    <aside className="exh-plaque">
      <p className="exh-plaque-k">For You..</p>
      <p className="exh-plaque-t">{work.title}</p>
      <button type="button" className="exh-plaque-go" onClick={() => onSelect(work)}>
        Open in Theatre ›
      </button>
    </aside>
  );
}

function Drawer({
  name,
  line,
  work,
  fw,
  pearls,
  sizes,
  ratio,
  onSelect,
}: {
  name: string;
  line: string;
  work: ExploreWork;
  fw: string;
  pearls?: boolean;
  sizes?: string;
  ratio: number;
  onSelect: (work: ExploreWork) => void;
}) {
  return (
    <details className={`ex-would-drawer exh-drawer${pearls ? ' exh-pearls' : ''}`}>
      <summary>{name}</summary>
      <div className="exh-drawer-body">
        <p className="exh-drawer-line">{line}</p>
        <HangFrame work={work} fw={fw} ratio={ratio} sizes={sizes} onSelect={onSelect} />
      </div>
    </details>
  );
}

function HangRows({
  rows,
  byNo,
  seriesId,
  idPrefix,
  numbered,
  retitle,
  mobile,
  activeId,
  onSelect,
}: {
  rows: RowSpec[];
  byNo: Map<number, ExploreWork>;
  seriesId: HangId;
  idPrefix?: string;
  numbered?: boolean;
  retitle?: boolean;
  mobile?: boolean;
  activeId?: string;
  onSelect: (work: ExploreWork) => void;
}) {
  return (
    <div className="exh-rows">
      {rows.map((row, index) => {
        const cells = row.ns.flatMap((n) => {
          const work = byNo.get(n);
          return work ? [{ n, work }] : [];
        });
        const sum = cells.reduce((total, cell) => total + ratioFor(seriesId, cell.n), 0);
        return (
          <div
            key={`${idPrefix || 'row'}-${index}`}
            className={['exh-row', ...row.mods].filter(Boolean).join(' ')}
            style={
              {
                ['--sum' as string]: String(sum),
                ['--n' as string]: String(cells.length),
              } as CSSProperties
            }
          >
            {cells.map(({ n, work }) => {
              const ar = ratioFor(seriesId, n);
              const entry = hangFor(work);
              const sharp = entry && !entry.small ? entry : null;
              return (
              <div
                key={work.id}
                id={idPrefix ? `${idPrefix}${nn(n)}` : undefined}
                className="exh-cell"
                style={{ ['--ar' as string]: String(ar) } as CSSProperties}
              >
                <WorkCard
                  work={retitle ? { ...work, title: work.title.replace(' - ', '\u00a0- ') } : work}
                  index={n}
                  isActive={activeId === work.id}
                  onSelect={() => onSelect(work)}
                  srcSet={sharp ? hangSrcSet(sharp.url, sharp.w) : undefined}
                  sizes={sharp ? tileSizes(Boolean(mobile), ar, sum) : undefined}
                  width={sharp ? sharp.w : undefined}
                  height={sharp ? sharp.h : undefined}
                  loading="lazy"
                />
                {numbered ? <p className="exh-num">No.{nn(n)}</p> : null}
              </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function LifeRail() {
  const railRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const links = [...rail.querySelectorAll('a')];
    const targets = links
      .map((link) => document.getElementById((link.getAttribute('href') || '').slice(1)))
      .filter((node): node is HTMLElement => Boolean(node));
    const mark = () => {
      const line = 120;
      let current = targets[0];
      for (const target of targets) {
        if (target.getBoundingClientRect().top <= line) current = target;
      }
      const id = current ? `#${current.id}` : '';
      links.forEach((link) => {
        if (id && link.getAttribute('href') === id) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      });
    };
    const observer = new IntersectionObserver(mark, {
      rootMargin: '-96px 0px -55% 0px',
      threshold: [0, 0.25, 1],
    });
    targets.forEach((target) => observer.observe(target));
    mark();
    return () => observer.disconnect();
  }, []);

  return (
    <nav className="exh-rail" aria-label="Jump to a number" ref={railRef}>
      {LI_DECADE.map((n) => (
        <a key={n} href={`#li-w-${nn(n)}`}>
          {nn(n)}
        </a>
      ))}
    </nav>
  );
}

function LifeMobile({
  rows,
  byNo,
  activeId,
  onSelect,
}: {
  rows: RowSpec[];
  byNo: Map<number, ExploreWork>;
  activeId?: string;
  onSelect: (work: ExploreWork) => void;
}) {
  const mobileRef = useRef<HTMLDivElement>(null);
  const chipRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [chipOn, setChipOn] = useState(false);

  useEffect(() => {
    const node = mobileRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => {
      setChipOn(Boolean(entry?.isIntersecting));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const closeSheet = () => {
    dialogRef.current?.close();
  };

  return (
    <div className="exh-mobile" ref={mobileRef}>
      <HangRows
        rows={rows}
        byNo={byNo}
        seriesId="life-impressions"
        idPrefix="li-m-"
        numbered
        mobile
        activeId={activeId}
        onSelect={onSelect}
      />
      <button
        type="button"
        className={`exh-chip${chipOn ? ' is-on' : ''}`}
        aria-haspopup="dialog"
        ref={chipRef}
        onClick={() => dialogRef.current?.showModal()}
      >
        01–56
      </button>
      <dialog
        className="exh-sheet"
        aria-label="Jump to a Life Impression"
        ref={dialogRef}
        onClose={() => chipRef.current?.focus({ preventScroll: true })}
        onClick={(e) => {
          if (e.target === e.currentTarget) closeSheet();
        }}
      >
        <div className="exh-sheet-head">
          <span>Life Impressions</span>
          <button type="button" onClick={closeSheet}>
            Close
          </button>
        </div>
        <div className="exh-sheet-grid">
          {Array.from({ length: 56 }, (_, i) => {
            const id = `li-m-${nn(i + 1)}`;
            return (
              <a
                key={id}
                href={`#${id}`}
                onClick={(e) => {
                  e.preventDefault();
                  closeSheet();
                  document.getElementById(id)?.scrollIntoView();
                }}
              >
                {nn(i + 1)}
              </a>
            );
          })}
        </div>
      </dialog>
    </div>
  );
}

function roseTitle(work: ExploreWork) {
  return work.title.replace(' - ', '\u00a0- ');
}

function RoseFrame({
  work,
  activeId,
  onSelect,
}: {
  work: ExploreWork;
  activeId?: string;
  onSelect: (work: ExploreWork) => void;
}) {
  const preview = catalogueThumbUrl(work.coverUrl, 420) || work.coverUrl || '';
  const entry = hangFor(work);
  const sharp = entry && !entry.small ? entry : null;
  return (
    <div className="exh-rose">
      <button
        type="button"
        className={`exh-frame${activeId === work.id ? ' is-active' : ''}`}
        style={{ ['--ar' as string]: String(3 / 4) } as CSSProperties}
        aria-label={`Open ${work.title} in Theatre`}
        onClick={() => onSelect(work)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={sharp?.url || hangSrc(work)}
          alt={imageAlt(work.id)}
          srcSet={sharp ? hangSrcSet(sharp.url, sharp.w) : undefined}
          sizes={sharp ? '(max-width: 699px) 46vw, 335px' : undefined}
          width={sharp ? sharp.w : undefined}
          height={sharp ? sharp.h : undefined}
          loading="lazy"
          decoding="async"
          onError={(e) => {
            const img = e.currentTarget;
            if (img.getAttribute('srcset')) {
              img.removeAttribute('srcset');
              img.removeAttribute('sizes');
              return;
            }
            if (preview && img.src !== preview) img.src = preview;
            else img.onerror = null;
          }}
        />
      </button>
      <p className="exh-rose-cap">{roseTitle(work)}</p>
    </div>
  );
}

function RoseRows({
  rows,
  byNo,
  activeId,
  onSelect,
}: {
  rows: RowSpec[];
  byNo: Map<number, ExploreWork>;
  activeId?: string;
  onSelect: (work: ExploreWork) => void;
}) {
  return (
    <div className="exh-rose-rows">
      {rows.map((row) => (
        <div className="exh-rose-row" key={row.ns.join('-')}>
          {row.ns.map((n) => {
            const work = byNo.get(n);
            return work ? (
              <RoseFrame key={work.id} work={work} activeId={activeId} onSelect={onSelect} />
            ) : null;
          })}
        </div>
      ))}
    </div>
  );
}

export function CollectionHang({ seriesId, works, activeId, onSelect }: Props) {
  const byNo = new Map(works.map((work) => [workNo(work), work]));
  if (seriesId === 'for-her') {
    return (
      <div className="exh exh--her">
        <ForHer works={works} byNo={byNo} activeId={activeId} onSelect={onSelect} />
      </div>
    );
  }
  const rows = (
    <HangRows
      rows={seriesId === 'for-you' ? YOU_WIDE_ROWS : LI_WIDE_ROWS}
      byNo={byNo}
      seriesId={seriesId}
      idPrefix={seriesId === 'life-impressions' ? 'li-w-' : undefined}
      numbered={seriesId === 'life-impressions'}
      activeId={activeId}
      onSelect={onSelect}
    />
  );

  return (
    <div className={`exh exh--${KEY[seriesId]}`}>
      {seriesId === 'for-you' ? <ForYou works={works} byNo={byNo} activeId={activeId} onSelect={onSelect} wide={rows} /> : null}
      {seriesId === 'life-impressions' ? (
        <>
          <div className="exh-wide exh-li">
            <LifeRail />
            {rows}
          </div>
          <LifeMobile rows={lifeMobileRows()} byNo={byNo} activeId={activeId} onSelect={onSelect} />
        </>
      ) : null}
    </div>
  );
}

function ForYou({
  works,
  byNo,
  activeId,
  onSelect,
  wide,
}: {
  works: ExploreWork[];
  byNo: Map<number, ExploreWork>;
  activeId?: string;
  onSelect: (work: ExploreWork) => void;
  wide: ReactNode;
}) {
  const letter = byTitle(works, 'The Letter');
  const message = byTitle(works, 'A Message For You..');
  const bouquet = byTitle(works, 'Full Bouquet');
  return (
    <>
      {letter ? (
        <div className="exh-pair">
          <HangFrame work={letter} ratio={ratioFor('for-you', workNo(letter))} onSelect={onSelect} />
          <Plaque work={letter} onSelect={onSelect} />
        </div>
      ) : null}
      <div className="exh-wide">{wide}</div>
      <div className="exh-mobile">
        <HangRows
          rows={YOU_MOBILE_ROWS}
          byNo={byNo}
          seriesId="for-you"
          mobile
          activeId={activeId}
          onSelect={onSelect}
        />
      </div>
      {message ? (
        <div className="exh-pair exh-pair--rev">
          <HangFrame work={message} ratio={ratioFor('for-you', workNo(message))} onSelect={onSelect} />
          <Plaque work={message} onSelect={onSelect} />
        </div>
      ) : null}
      {bouquet ? (
        <Drawer
          name="Full Bouquet"
          line="One of one, given to the one who held all twelve roses at mint. The whole story, kept together.."
          work={bouquet}
          fw="min(100%, 760px)"
          ratio={ratioFor('for-you', workNo(bouquet))}
          onSelect={onSelect}
        />
      ) : null}
    </>
  );
}

function ForHer({
  works,
  byNo,
  activeId,
  onSelect,
}: {
  works: ExploreWork[];
  byNo: Map<number, ExploreWork>;
  activeId?: string;
  onSelect: (work: ExploreWork) => void;
}) {
  const pearls = byTitle(works, 'PearlsNRoses');
  return (
    <>
      <section className="sn-wall exh-rose-wall" aria-label="For Her..">
        <i className="sn-lamp" aria-hidden="true" />
        <div className="exh-wide">
          <RoseRows rows={HER_ROWS} byNo={byNo} activeId={activeId} onSelect={onSelect} />
        </div>
        <div className="exh-mobile">
          <RoseRows rows={HER_MOBILE_ROWS} byNo={byNo} activeId={activeId} onSelect={onSelect} />
        </div>
        <p className="exh-rose-forever">Digital flowers.. the kind that last forever.</p>
      </section>
      {pearls ? (
        <Drawer
          name="PearlsNRoses"
          line="PearlsNRoses. A thank you, claimed by those who minted all five EtherRoses.."
          work={pearls}
          fw="min(72%, 420px)"
          pearls
          sizes={PEARLS_SIZES}
          ratio={ratioFor('for-her', workNo(pearls))}
          onSelect={onSelect}
        />
      ) : null}
    </>
  );
}
