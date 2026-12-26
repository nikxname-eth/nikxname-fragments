import { useCallback, useEffect, useMemo, useState } from 'react';
import Head from 'next/head';
import {
  X_PROFILE,
  getBlossomCanvasWork,
  getSeriesById,
  getWorksBySeries,
  type ExploreWork,
  type SeriesId,
} from '../config/catalog';
import { getAfbSpecialEditions } from '../lib/chainWorks';
import { getEmbersWorks } from '../lib/embersWorks';
import { AfbEmbers } from './AfbEmbers';
import { VoidCollection } from './VoidCollection';
import { CollectionHang, isCollectionHang } from './CollectionHang';
import { OnesCollection } from './OnesCollection';
import { useAfterglowUnlocked, useReleaseTick } from '../lib/afterglowLock';
import { isWorkReleased } from '../lib/release';
import { HOST_TO_SERIES, SERIES_IDS, collectionHref } from '../lib/sites';
import { canonicalSlug, findWorkBySlug } from '../lib/workSlug';
import { collectionGraph, seriesMetaDescription, trimShare, workShareDescription } from '../lib/discover';
import { shareCardUrl } from '../lib/previews';
import { shareAssetsForSeries } from '../lib/shareAssets';
import { WorkStage } from './WorkStage';
import { WorkCard } from './WorkCard';
import { AfbCanvas, AfbFragments } from './AfbCanvas';
import { AfbPuzzlingEye, AfbWillIt } from './AfbPrelude';
import { ShareDownloads } from './ShareDownloads';
import { SeriesCopy } from './SeriesCopy';
import { CollectorFold } from './CollectorFold';
import { ThemeGlyph, WayArrow } from './Marks';
import { SiteBanner } from './SiteBanner';

type Props = {
  seriesId: SeriesId;
  itemSlug?: string | null;
};

export function CollectionSite({ seriesId, itemSlug }: Props) {
  const [dark, setDark] = useState(true);
  const [selected, setSelected] = useState<ExploreWork | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const afterglowOpen = useAfterglowUnlocked();
  const releaseTick = useReleaseTick();

  useEffect(() => {
    setNow(Date.now());
  }, [releaseTick, afterglowOpen]);

  const series = getSeriesById(seriesId);
  const works = useMemo(() => getWorksBySeries(seriesId, now), [seriesId, now, afterglowOpen, releaseTick]);
  const afbEditions = useMemo(
    () => (seriesId === 'a-familiar-burn' ? getAfbSpecialEditions(now) : []),
    [seriesId, now, afterglowOpen, releaseTick],
  );
  const embers = useMemo(
    () => (seriesId === 'a-familiar-burn' ? getEmbersWorks(now) : []),
    [seriesId, now, afterglowOpen, releaseTick],
  );
  const theatreList = useMemo(() => {
    if (seriesId === 'a-familiar-burn') {
      const canvas = getBlossomCanvasWork('still');
      const head = isWorkReleased(canvas.id, now) ? [canvas] : [];
      return [...head, ...works, ...embers, ...afbEditions];
    }
    return works;
  }, [seriesId, works, embers, afbEditions, now, releaseTick]);
  const shareAssets = useMemo(() => shareAssetsForSeries(seriesId), [seriesId, afterglowOpen, releaseTick]);

  const onCollectionHost = () =>
    typeof window !== 'undefined' && Boolean(HOST_TO_SERIES[window.location.hostname.replace(/^www\./, '')]);

  const openWork = useCallback(
    (work: ExploreWork, replace = false) => {
      setSelected(work);
      const slug = canonicalSlug(work);
      const href = onCollectionHost() ? `/${slug}` : `/${seriesId}/${slug}`;
      window.history[replace ? 'replaceState' : 'pushState'](null, '', href);
    },
    [seriesId],
  );

  const closeTheatre = useCallback(() => {
    setSelected(null);
    const href = onCollectionHost() ? '/' : `/${seriesId}`;
    window.history.replaceState(null, '', href);
  }, [seriesId]);

  useEffect(() => {
    if (!itemSlug) return;
    const hit = findWorkBySlug(theatreList, itemSlug);
    if (hit) openWork(hit, true);
  }, [itemSlug, theatreList, openWork]);

  const landingWork = itemSlug ? findWorkBySlug(theatreList, itemSlug) : undefined;
  const cardWork = landingWork || works[0];
  const seriesLabel = series?.label ?? seriesId;
  const ogImage = landingWork
    ? `https://explore.nikxart.xyz/${canonicalSlug(landingWork)}/share.jpg`
    : cardWork
      ? shareCardUrl(cardWork)
      : 'https://assets.nikxart.xyz/og/life-impression-02.jpg';
  const ogAlt = cardWork ? `${cardWork.title}, from ${seriesLabel}, by Nikxname` : seriesLabel;
  const pageUrl = itemSlug
    ? collectionHref(seriesId, landingWork ? canonicalSlug(landingWork) : itemSlug)
    : collectionHref(seriesId);
  const title = landingWork
    ? `${landingWork.title} · ${seriesLabel} · Nikxname`
    : `${seriesLabel} · Nikxname`;
  const description = landingWork
    ? workShareDescription(landingWork, seriesLabel)
    : seriesMetaDescription(seriesId) || trimShare(series?.description || 'A collection from Nikxname.');
  const compact = seriesId === 'a-familiar-burn';
  const collectionOrder = SERIES_IDS;
  const collectionIdx = collectionOrder.indexOf(seriesId as (typeof collectionOrder)[number]);
  const nextSeriesId =
    collectionIdx >= 0 ? collectionOrder[(collectionIdx + 1) % collectionOrder.length] : null;
  const nextSeries = nextSeriesId ? getSeriesById(nextSeriesId) : null;

  return (
    <>
      <Head>
        <title>{title}</title>
        <meta name="description" content={description} key="description" />
        <link rel="canonical" href={pageUrl} />
        <meta property="og:type" content={landingWork ? 'article' : 'website'} key="og-type" />
        <meta property="og:url" content={pageUrl} key="og-url" />
        <meta property="og:title" content={title} key="og-title" />
        <meta property="og:description" content={description} key="og-desc" />
        <meta property="og:image" content={ogImage} key="og-image" />
        <meta property="og:image:width" content="1200" key="og-image-w" />
        <meta property="og:image:height" content="630" key="og-image-h" />
        <meta property="og:image:type" content="image/jpeg" key="og-image-type" />
        <meta property="og:image:alt" content={ogAlt} key="og-image-alt" />
        <meta name="twitter:card" content="summary_large_image" key="twitter-card" />
        <meta name="twitter:title" content={title} key="twitter-title" />
        <meta name="twitter:description" content={description} key="twitter-desc" />
        <meta name="twitter:image" content={ogImage} key="twitter-image" />
        <meta name="robots" content="index,follow" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(collectionGraph(seriesId, pageUrl, landingWork)).replace(/</g, '\\u003c'),
          }}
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
              <a className="ex-nav-link ex-nav-who" href="/who">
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

        <section className="ex-series-intro ex-collection-hero">
          <p className="ex-series-label">{series?.tagline}</p>
          {landingWork ? (
            <h2 className="ex-series-title">{series?.label}</h2>
          ) : (
            <h1 className="ex-series-title">{series?.label}</h1>
          )}
          {seriesId === 'a-familiar-burn' ? (
            <p className="ex-series-desc">
              Twenty-seven fragments, one canvas. Gathered over weeks, by the people who kept coming back..
            </p>
          ) : seriesId === 'one-of-ones' ? (
            <p className="ex-series-desc">
              One-of-one digital paintings and animated works. Each its own world, held on{'\u2011'}chain..
            </p>
          ) : series?.lead &&
            (seriesId === 'the-void' || seriesId === 'life-impressions' || seriesId === 'for-her') &&
            series.description ? (
            <SeriesCopy text={series.lead} full={series.description} className="ex-series-desc" />
          ) : series?.description ? (
            <SeriesCopy text={series.description} className="ex-series-desc" />
          ) : null}
        </section>

        <div className={`ex-grid-wrap${compact ? ' ex-grid-wrap--afb' : ''}`}>
          {seriesId === 'a-familiar-burn' && afbEditions[0] ? (
            <AfbPuzzlingEye
              work={afbEditions[0]}
              isActive={selected?.id === afbEditions[0].id}
              onOpen={(w) => openWork(w)}
            />
          ) : null}
          {seriesId === 'a-familiar-burn' && (
            <AfbCanvas
              onOpen={(mode) => {
                const canvas = getBlossomCanvasWork(mode);
                setSelected(canvas);
              }}
            />
          )}
          {works.length === 0 && seriesId !== 'a-familiar-burn' ? (
            <p className="ex-empty">Works for this collection will appear once synced.</p>
          ) : seriesId === 'the-void' ? (
            <VoidCollection
              works={works}
              activeId={selected?.id}
              onSelect={(w) => openWork(w)}
            />
          ) : isCollectionHang(seriesId) ? (
            <CollectionHang
              seriesId={seriesId}
              works={works}
              activeId={selected?.id}
              onSelect={(w) => openWork(w)}
            />
          ) : seriesId === 'one-of-ones' ? (
            <OnesCollection
              works={works}
              activeId={selected?.id}
              onSelect={(w) => openWork(w)}
            />
          ) : seriesId === 'a-familiar-burn' ? null : (
            <div className="ex-grid">
              {works.map((work, i) => (
                <WorkCard
                  key={work.id}
                  work={work}
                  index={i}
                  compact={compact}
                  isActive={selected?.id === work.id}
                  onSelect={(w) => openWork(w)}
                />
              ))}
            </div>
          )}
          {seriesId === 'a-familiar-burn' ? (
            <AfbFragments>
              {works.length === 0 ? (
                <p className="ex-empty">Works for this collection will appear once synced.</p>
              ) : (
                <div className="ex-grid ex-grid--afb">
                  {works.map((work, i) => (
                    <WorkCard
                      key={work.id}
                      work={work}
                      index={i}
                      compact
                      isActive={selected?.id === work.id}
                      onSelect={(w) => openWork(w)}
                    />
                  ))}
                </div>
              )}
            </AfbFragments>
          ) : null}
          {seriesId === 'a-familiar-burn' ? <AfbWillIt /> : null}

          {seriesId === 'a-familiar-burn' && embers.length ? (
            <>
              <AfbEmbers
                works={embers}
                activeId={selected?.id}
                onSelect={(w) => openWork(w)}
              />
            </>
          ) : null}
        </div>

        <ShareDownloads assets={shareAssets} />

        {nextSeries && nextSeriesId ? (
          <nav className="ex-collection-next" aria-label="Next collection">
            <a href={collectionHref(nextSeriesId)}>
              <span className="ex-collection-next-kicker">Next collection</span>
              <span className="ex-collection-next-name">{nextSeries.label}</span>
              <span className="ex-collection-next-arrow" aria-hidden>
                <WayArrow dir="right" />
              </span>
            </a>
          </nav>
        ) : null}

        <footer className="ex-footer">
          <span className="ex-footer-copy">© 2026 Nikxname · {series?.label}</span>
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
        works={theatreList}
        onClose={closeTheatre}
        onNavigate={(w) => openWork(w)}
      />
    </>
  );
}
