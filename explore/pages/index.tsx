import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import Head from 'next/head';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ARTIST,
  SERIES,
  X_PROFILE,
  BLOSSOM_CANVAS,
  BLOSSOM_STILL_SIZES,
  BLOSSOM_STILL_SRCSET,
  getAllWorks,
  getBlossomCanvasWork,
  getWorksBySeries,
  type ExploreWork,
  type SeriesId,
} from '../config/catalog';
import { getAfbSpecialEditions } from '../lib/chainWorks';
import { VoidCollection } from '../components/VoidCollection';
import { CollectionHang, isCollectionHang } from '../components/CollectionHang';
import { OnesCollection } from '../components/OnesCollection';
import { getFeatureCacheItems, optimizeAssetUrl, resolveFeatureMedia } from '../lib/previews';
import { WorkStage } from '../components/WorkStage';
import { WorkCard } from '../components/WorkCard';
import { AfbCanvas, AfbFragments } from '../components/AfbCanvas';
import { AfbPuzzlingEye, AfbWillIt } from '../components/AfbPrelude';
import { useAfterglowUnlocked, useReleaseTick } from '../lib/afterglowLock';
import { withAfterglowForce } from '../lib/afterglowGate';
import { isWorkReleased } from '../lib/release';
import { collectionHref } from '../lib/sites';
import { exploreHomeGraph } from '../lib/discover';
import { site } from '../lib/content';
import { SiteBanner } from '../components/SiteBanner';

import { SeriesCopy } from '../components/SeriesCopy';
import { AfbEmbers } from '../components/AfbEmbers';
import { ShareDownloads } from '../components/ShareDownloads';
import { getEmbersWorks } from '../lib/embersWorks';
import { allShareAssets } from '../lib/shareAssets';
import { CollectorFold } from '../components/CollectorFold';
import { ThemeGlyph } from '../components/Marks';
import { SideNotesNiche } from '../components/SideNotesNiche';

/** Collection bar only (no Market) */
const COLLECTION_NAV: { id: SeriesId; label: string }[] = SERIES.filter(
  (s) => s.id !== 'market',
).map((s) => ({
  id: s.id,
  label: s.id === 'one-of-ones' ? '1 of 1' : s.label,
}));

const FEATURE_ROTATE_MS = 8_000;
const BANNER_FRAGMENT_KEY = 'ex-banner-fragment';
const BANNER_DOTS = 5;

function isBannerExcluded(work: { id?: string; title?: string }) {
  const title = (work.title || '').trim().toLowerCase();
  return title === 'full bouquet' || work.id === 'for-you-13';
}

function isBannerFragment(work: { id?: string; kind?: string }) {
  return work.kind === 'fragment' || /^fragment-\d+$/.test(work.id || '');
}

/** Banner only. Cards, spine and work.title keep the full name. */
function bannerTitle(work: ExploreWork) {
  if (work.seriesId !== 'life-impressions') return work.title;
  const num = work.title.match(/(\d+)\s*$/);
  if (!num) return work.title;
  return `No.${num[1].padStart(2, '0')}`;
}

/** One fragment for the whole visit. Other series stay in the rotation. */
function capBannerFragments(list: ExploreWork[]): ExploreWork[] {
  const fragments = list.filter(isBannerFragment);
  if (fragments.length <= 1) return list;
  let keep = fragments[0].id;
  if (typeof window !== 'undefined') {
    try {
      const ids = fragments.map((work) => work.id);
      const saved = sessionStorage.getItem(BANNER_FRAGMENT_KEY);
      if (saved && ids.includes(saved)) keep = saved;
      else {
        keep = ids[Math.floor(Math.random() * ids.length)];
        sessionStorage.setItem(BANNER_FRAGMENT_KEY, keep);
      }
    } catch {
      /* the first fragment stays */
    }
  }
  return list.filter((work) => !isBannerFragment(work) || work.id === keep);
}

type GridDensity = 's' | 'm' | 'l';

function frameHdWidth(viewport: number) {
  if (viewport < 700) return 900;
  if (viewport < 1200) return 1400;
  return 1800;
}

const DENSITY: Record<GridDensity, { label: string; min: string; icon: number }> = {
  s: { label: 'Small', min: '96px', icon: 8 },
  m: { label: 'Medium', min: '148px', icon: 12 },
  l: { label: 'Large', min: '200px', icon: 16 },
};

function centerPipeTab(inner: HTMLElement, tab: HTMLElement) {
  if (!window.matchMedia('(max-width: 820px)').matches) return;
  const tabBox = tab.getBoundingClientRect();
  const innerBox = inner.getBoundingClientRect();
  inner.scrollLeft += tabBox.left - innerBox.left - (inner.clientWidth - tabBox.width) / 2;
}

export default function ExploreHome() {
  const [dark, setDark] = useState(true);
  const [filter, setFilter] = useState<SeriesId>('a-familiar-burn');
  const [selected, setSelected] = useState<ExploreWork | null>(null);
  const [theatreWorks, setTheatreWorks] = useState<ExploreWork[] | null>(null);
  const [density, setDensity] = useState<GridDensity>('m');

  const [feature, setFeature] = useState<ExploreWork | null>(null);
  const [featAr, setFeatAr] = useState(1.5);
  const dotStep = useRef(0);
  const pipeInnerRef = useRef<HTMLDivElement>(null);
  const pipeBandRef = useRef<HTMLElement>(null);
  const featureHangRef = useRef<HTMLDivElement>(null);
  const [bannerDot, setBannerDot] = useState(0);
  /** Pause banner rotation while Theatre is open or the lead frame is off-screen */
  const [bannerAway, setBannerAway] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const afterglowOpen = useAfterglowUnlocked();
  const releaseTick = useReleaseTick();

  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [releaseTick, afterglowOpen]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('ex-grid-density') as string | null;
      if (saved === 'xl' || saved === 'l') {
        const mobile = typeof window !== 'undefined' && window.matchMedia('(max-width: 720px)').matches;
        setDensity(mobile ? 'm' : 'l');
      } else if (saved && saved in DENSITY) setDensity(saved as GridDensity);
    } catch {
      /* ignore */
    }
  }, []);

  const archiveWorks = useMemo(
    () => getAllWorks(now).filter((w) => w.kind !== 'market' && w.seriesId !== 'market'),
    [now, afterglowOpen, releaseTick],
  );

  /**
   * Landing rotation pool: prefer R2 feature-cache works (pre-synced HD ≥1500px).
   * Falls back to full archive until cache is populated.
   */
  const rotatePool = useMemo(() => {
    const cached = getFeatureCacheItems();
    if (cached.length >= 2) {
      const byId = new Map(archiveWorks.map((w) => [w.id, w]));
      const mapped = cached
        .map((c) => byId.get(c.workId))
        .filter((w): w is ExploreWork => {
          if (!w) return false;
          return !isBannerExcluded(w);
        });
      if (mapped.length >= 2) return capBannerFragments(mapped);
    }
    return capBannerFragments(archiveWorks.filter((w) => !isBannerExcluded(w)));
  }, [archiveWorks]);

  // Lead with a random work once pool is ready
  useEffect(() => {
    if (!rotatePool.length || feature) return;
    const pick = rotatePool[Math.floor(Math.random() * rotatePool.length)];
    setFeature(pick);
  }, [rotatePool, feature]);

  // Preload next HD, then swap - never change frame before the image is ready
  useEffect(() => {
    if (bannerAway || !rotatePool.length || selected) return;

    let cancelled = false;
    let timer: number | undefined;

    const scheduleNext = () => {
      if (rotatePool.length < 2) return;
      const current = feature;
      let next = rotatePool[Math.floor(Math.random() * rotatePool.length)];
      let guard = 0;
      while (current && next.id === current.id && guard < 12) {
        next = rotatePool[Math.floor(Math.random() * rotatePool.length)];
        guard += 1;
      }

      const pair = resolveFeatureMedia(next);
      const hd = pair.isGif
        ? pair.hd
        : optimizeAssetUrl(pair.hd, { width: frameHdWidth(window.innerWidth), quality: 84 });
      const ready = preloadImage(hd || pair.lqip);

      timer = window.setTimeout(async () => {
        if (cancelled) return;
        const ok = await ready;
        if (cancelled) return;
        if (!ok) {
          scheduleNext();
          return;
        }
        setFeature(next);
        scheduleNext();
      }, FEATURE_ROTATE_MS);
    };

    scheduleNext();
    return () => {
      cancelled = true;
      if (timer != null) window.clearTimeout(timer);
    };
  }, [rotatePool, bannerAway, selected, feature?.id]);

  useEffect(() => {
    if (!feature) return;
    setBannerDot(dotStep.current % BANNER_DOTS);
    dotStep.current += 1;
  }, [feature?.id]);

  useEffect(() => {
    const el = document.getElementById('top');
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => setBannerAway(!entry.isIntersecting),
      { threshold: 0.12, rootMargin: '-58px 0px 0px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const setDensityPersist = (d: GridDensity) => {
    setDensity(d);
    try {
      localStorage.setItem('ex-grid-density', d);
    } catch {
      /* ignore */
    }
  };

  const works = useMemo(() => getWorksBySeries(filter, now), [filter, now, afterglowOpen, releaseTick]);
  const sidePair = useMemo(() => {
    if (filter !== 'side-notes') return null;
    const list = withAfterglowForce(true, () => getWorksBySeries('side-notes', now));
    const burnout = list.find((work) => work.tokenId === 1);
    const afterglow = list.find((work) => work.tokenId === 2);
    if (!burnout || !afterglow) return null;
    return { burnout, afterglow };
  }, [filter, now, afterglowOpen, releaseTick]);
  const afbEditions = useMemo(
    () => (filter === 'a-familiar-burn' ? getAfbSpecialEditions(now) : []),
    [filter, now, afterglowOpen, releaseTick],
  );
  const embers = useMemo(
    () => (filter === 'a-familiar-burn' ? getEmbersWorks(now) : []),
    [filter, now, afterglowOpen, releaseTick],
  );
  const shareAssets = useMemo(() => allShareAssets(), [afterglowOpen, releaseTick]);

  const activeSeries = SERIES.find((s) => s.id === filter);

  const openTheatre = (work: ExploreWork, list: ExploreWork[]) => {
    setTheatreWorks(list);
    setSelected(work);
  };

  const theatreListFor = (work: ExploreWork): ExploreWork[] => {
    const list = getWorksBySeries(work.seriesId, now);
    if (work.seriesId === 'a-familiar-burn') {
      const canvas = getBlossomCanvasWork('still');
      const head = isWorkReleased(canvas.id, now) ? [canvas] : [];
      return [...head, ...list, ...getEmbersWorks(now), ...getAfbSpecialEditions(now)];
    }
    return list.length ? list : [work];
  };

  const openWorkInTheatre = (work: ExploreWork) => {
    openTheatre(work, theatreListFor(work));
  };

  const openSideNote = (work: ExploreWork) => {
    const list = withAfterglowForce(true, () => getWorksBySeries('side-notes', now));
    openWorkInTheatre(work);
    if (list.length) setTheatreWorks(list);
  };

  const openRandomInTheatre = () => {
    if (!archiveWorks.length) return;
    const pick = archiveWorks[Math.floor(Math.random() * archiveWorks.length)];
    const list = getWorksBySeries(pick.seriesId, now);
    openTheatre(pick, list.length ? list : [pick]);
  };

  const shiftSeries = (seriesId: SeriesId) => {
    const list = getWorksBySeries(seriesId, now);
    if (!list.length) return;
    openTheatre(list[0], list);
    setFilter(seriesId);
  };

  const selectCollection = (id: SeriesId) => {
    const band = pipeBandRef.current;
    const intro = document.querySelector<HTMLElement>('.ex-below-fold > .ex-series-intro');
    if (band && intro) {
      const navH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 0;
      const natural = intro.getBoundingClientRect().top + window.scrollY - band.offsetHeight - navH;
      if (window.scrollY > natural + 1) {
        const top = natural;
        requestAnimationFrame(() => window.scrollTo({ top }));
      }
    }
    setFilter(id);
    const next = id === 'a-familiar-burn'
      ? window.location.pathname
      : `${window.location.pathname}?collection=${id}`;
    const here = `${window.location.pathname}${window.location.search}`;
    if (here !== next) history.pushState({ collection: id }, '', next);
  };

  useEffect(() => {
    const fromUrl = () => {
      const param = new URLSearchParams(window.location.search).get('collection');
      if (param && SERIES.some((series) => series.id === param)) setFilter(param as SeriesId);
      else setFilter('a-familiar-burn');
    };
    fromUrl();
    window.addEventListener('popstate', fromUrl);
    return () => window.removeEventListener('popstate', fromUrl);
  }, []);

  useEffect(() => {
    const el = pipeInnerRef.current;
    if (!el) return;
    const syncFade = () => {
      const max = el.scrollWidth - el.clientWidth;
      el.classList.toggle('is-overflowing', max > 2);
      el.classList.toggle('is-scrolled', el.scrollLeft > 2);
      el.classList.toggle('is-at-end', max <= 2 || el.scrollLeft >= max - 2);
    };
    const frame = window.requestAnimationFrame(() => {
      const active = el.querySelector<HTMLElement>('[aria-selected="true"]');
      if (active) centerPipeTab(el, active);
      syncFade();
    });
    el.addEventListener('scroll', syncFade, { passive: true });
    window.addEventListener('resize', syncFade);
    return () => {
      window.cancelAnimationFrame(frame);
      el.removeEventListener('scroll', syncFade);
      window.removeEventListener('resize', syncFade);
    };
  }, [filter]);

  useEffect(() => {
    const band = pipeBandRef.current;
    if (!band) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const stickTop = parseFloat(getComputedStyle(band).top) || 0;
      const stuck = window.scrollY > 0 && band.getBoundingClientRect().top <= stickTop + 0.5;
      band.classList.toggle('is-stuck', stuck);
    };
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const featureSeriesLabel =
    COLLECTION_NAV.find((c) => c.id === feature?.seriesId)?.label ??
    activeSeries?.label ??
    '';
  const spineLabel = featureSeriesLabel.toUpperCase();
  const spineChars = Math.max(4, spineLabel.length);
  const featureSpineTight = spineChars >= 12;

  useLayoutEffect(() => {
    const hang = featureHangRef.current;
    if (!hang) return;
    const px = (n: number) => `${Math.round(n * 10) / 10}px`;
    const measure = () => {
      const stage = hang.querySelector<HTMLElement>('.ex-feature-stage');
      if (!stage) return;
      const hangBox = hang.getBoundingClientRect();
      const stageBox = stage.getBoundingClientRect();
      const next: Record<string, string> = {
        '--spine-max': px(stageBox.height),
        '--spine-inset-top': px(Math.max(0, stageBox.top - hangBox.top)),
      };
      for (const [key, value] of Object.entries(next)) {
        if (hang.style.getPropertyValue(key) !== value) hang.style.setProperty(key, value);
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(hang);
    for (const sel of ['.ex-feature-stage', '.ex-feature-frame']) {
      const el = hang.querySelector(sel);
      if (el) ro.observe(el);
    }
    return () => ro.disconnect();
  });

  return (
    <>
      <Head>
        <link
          rel="preload"
          as="image"
          href={BLOSSOM_CANVAS.stillSrc1280}
          {...{
            imagesrcset: BLOSSOM_STILL_SRCSET,
            imagesizes: BLOSSOM_STILL_SIZES,
          }}
          fetchPriority="high"
        />
        <title>Nikxname · Digital paintings</title>
        <meta
          name="description"
          content="Nikxname paints on-chain.. A Familiar Burn, The Void, Life Impressions, For Her.., For You.. and the 1 of 1."
          key="description"
        />
        <meta name="robots" content="index,follow" />
        <link rel="canonical" href="https://explore.nikxart.xyz/" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(exploreHomeGraph()).replace(/</g, '\\u003c') }}
        />
      </Head>

      <div className="glow glow-r" />
      <div className="glow glow-b" />

      <h1
        style={{
          position: 'absolute',
          width: '1px',
          height: '1px',
          overflow: 'hidden',
          clip: 'rect(0 0 0 0)',
          whiteSpace: 'nowrap',
        }}
      >
        Nikxname · Digital paintings
      </h1>
      <motion.div
        className={`ex${dark ? '' : ' theme-light'}`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.9 }}
        style={
          {
            ['--ex-grid-min' as string]: DENSITY[filter === 'side-notes' ? 'm' : density].min,
            ['--spine-chars' as string]: String(spineChars),
          } as CSSProperties
        }
      >
        <header className="ex-nav">
          <div className="ex-nav-left">
            <a className="ex-mark" href="https://nikxart.xyz">
              Nikxname
            </a>
            <nav className="ex-nav-links" aria-label="Primary">
              <a className="ex-nav-link is-active" href="/" aria-current="page">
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

        {/* Above the fold: slightly lighter wall + main frame */}
        <div className="ex-above-fold">
          <section
            className="ex-feature"
            id="top"
            aria-label="Featured artwork"
            data-banner-fragments={rotatePool.filter(isBannerFragment).length}
          >
            <div
              ref={featureHangRef}
              className="ex-feature-hang"
              style={{ ['--spine-chars' as string]: String(spineChars) } as CSSProperties}
            >
              <AnimatePresence mode="wait">
                {feature && (
                  <motion.h1
                    key={feature.seriesId}
                    className={`ex-feature-spine${featureSpineTight ? ' is-tight' : ''}`}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.45 }}
                  >
                    {spineLabel}
                  </motion.h1>
                )}
              </AnimatePresence>
              <div className="ex-feature-column">
                <div className="ex-feature-stage">
                  <button
                    type="button"
                    className="ex-feature-frame"
                    style={{ ['--feat-ar' as string]: String(featAr) } as CSSProperties}
                    onClick={() => {
                      if (!feature) return;
                      openWorkInTheatre(feature);
                    }}
                    disabled={!feature}
                    aria-label={feature ? `Open ${feature.title} in Theatre` : 'Loading artwork'}
                  >
                    <span className="ex-feature-mat">
                      {feature ? (
                        <FeatureFrameMedia
                          work={feature}
                          onRatio={(w, h) => {
                            if (w > 0 && h > 0) setFeatAr(w / h);
                          }}
                        />
                      ) : (
                        <div className="ex-feature-placeholder">
                          <span className="ex-theatre-loading-dot" />
                        </div>
                      )}
                    </span>
                    {feature && <PixelCascadeSweep key={`sweep-${feature.id}`} />}
                  </button>
                </div>
                <div className="ex-feature-dots" aria-hidden="true">
                  {Array.from({ length: BANNER_DOTS }, (_, i) => (
                    <i key={i} className={i === bannerDot ? 'is-on' : ''} />
                  ))}
                </div>
              </div>
              {feature ? (
                <aside className="ex-feature-plaque">
                  <p className="ex-feature-kicker">{featureSeriesLabel}</p>
                  <p className="ex-feature-name">{bannerTitle(feature)}</p>
                  <button
                    type="button"
                    className="ex-feature-open"
                    onClick={() => openWorkInTheatre(feature)}
                  >
                    Open in Theatre
                  </button>
                  <a className="ex-feature-enter" href={collectionHref(feature.seriesId)}>
                    <span className="ex-feature-enter-desk">Explore</span>
                    <span className="ex-feature-enter-phone">Explore ›</span>
                  </a>
                </aside>
              ) : null}
            </div>
          </section>
        </div>

        {/* Below the fold: darker band (collections, grid, world) */}
        <div className="ex-below-fold">
        {/* Pipe collection band under art */}
        <nav className="ex-pipe-band" id="collections" aria-label="Collections" ref={pipeBandRef}>
          <div className="ex-pipe-inner" role="tablist" ref={pipeInnerRef}>
            {COLLECTION_NAV.map((item) => (
              <span key={item.id} className="ex-pipe-item">
                <a
                  href={collectionHref(item.id)}
                  role="tab"
                  aria-selected={filter === item.id}
                  className={`ex-pipe-link${filter === item.id ? ' is-active' : ''}`}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    const inner = pipeInnerRef.current;
                    if (inner) centerPipeTab(inner, e.currentTarget);
                    selectCollection(item.id);
                  }}
                >
                  {item.label}
                </a>
              </span>
            ))}
          </div>
          <div className="ex-pipe-tools">
            {filter !== 'a-familiar-burn' && filter !== 'the-void' && filter !== 'one-of-ones' && filter !== 'side-notes' && !isCollectionHang(filter) && (
              <div className="ex-density" role="group" aria-label="Catalogue size">
                <span className="ex-density-label">Size</span>
                {(Object.keys(DENSITY) as GridDensity[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    data-size={d}
                    className={`ex-density-btn${density === d ? ' is-active' : ''}`}
                    onClick={() => setDensityPersist(d)}
                    aria-pressed={density === d}
                    aria-label={DENSITY[d].label}
                    title={DENSITY[d].label}
                  >
                    <span
                      className="ex-density-sq"
                      style={{ width: DENSITY[d].icon, height: DENSITY[d].icon }}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        </nav>

        {activeSeries && (
          <div className="ex-series-intro">
            <p className="ex-series-label">{activeSeries.tagline}</p>
            <h2 className="ex-series-title">
              {activeSeries.id !== 'market' ? (
                <a
                  href={collectionHref(activeSeries.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {activeSeries.label}
                </a>
              ) : (
                activeSeries.label
              )}
            </h2>
            {activeSeries.lead.trim() ? (
              <SeriesCopy
                text={activeSeries.lead}
                full={
                  activeSeries.id === 'the-void' ||
                  activeSeries.id === 'life-impressions' ||
                  activeSeries.id === 'for-her'
                    ? activeSeries.description
                    : undefined
                }
                className="ex-series-desc"
              />
            ) : null}
          </div>
        )}

        {filter === 'side-notes' && sidePair ? (
          <SideNotesNiche
            burnout={sidePair.burnout}
            afterglow={sidePair.afterglow}
            onOpen={openSideNote}
          />
        ) : (
        <div className={`ex-grid-wrap${filter === 'a-familiar-burn' ? ' ex-grid-wrap--afb' : ''}`}>
          {filter === 'a-familiar-burn' && afbEditions[0] ? (
            <AfbPuzzlingEye
              work={afbEditions[0]}
              isActive={feature?.id === afbEditions[0].id}
              onOpen={openWorkInTheatre}
            />
          ) : null}
          {filter === 'a-familiar-burn' && (
            <AfbCanvas
              onOpen={(mode) => {
                const canvas = getBlossomCanvasWork(mode);
                openTheatre(canvas, [canvas, ...works, ...embers, ...afbEditions]);
              }}
            />
          )}
          {works.length === 0 && filter !== 'a-familiar-burn' ? (
            <p className="ex-empty">Works for this collection will appear once synced.</p>
          ) : filter === 'the-void' ? (
            <VoidCollection
              works={works}
              activeId={feature?.id}
              onSelect={openWorkInTheatre}
            />
          ) : isCollectionHang(filter) ? (
            <CollectionHang
              seriesId={filter}
              works={works}
              activeId={feature?.id}
              onSelect={openWorkInTheatre}
            />
          ) : filter === 'one-of-ones' ? (
            <OnesCollection
              works={works}
              activeId={feature?.id}
              onSelect={openWorkInTheatre}
            />
          ) : filter === 'a-familiar-burn' ? null : (
            <div className="ex-grid">
              {works.map((work, i) => (
                <WorkCard
                  key={work.id}
                  work={work}
                  index={i}
                  isActive={feature?.id === work.id}
                  onSelect={openWorkInTheatre}
                />
              ))}
            </div>
          )}
          {filter === 'a-familiar-burn' ? (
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
                      isActive={feature?.id === work.id}
                      compact
                      onSelect={openWorkInTheatre}
                    />
                  ))}
                </div>
              )}
            </AfbFragments>
          ) : null}
          {filter === 'a-familiar-burn' ? <AfbWillIt /> : null}

          {filter === 'a-familiar-burn' && embers.length ? (
            <>
              <AfbEmbers
                works={embers}
                activeId={feature?.id}
                onSelect={openWorkInTheatre}
              />
            </>
          ) : null}
        </div>
        )}

        <ShareDownloads
          assets={shareAssets}
          filterable
          defaultCollection={filter === 'market' ? 'all' : filter}
        />

        <section className="ex-ethos" id="ethos">
          <blockquote className="ex-ethos-quote">
            <p>&ldquo;{ARTIST.ethos}&rdquo;</p>
            <footer>- {ARTIST.name}</footer>
          </blockquote>
          <p className="ex-ethos-note">{site.home.ethosNote}</p>
        </section>

        <footer className="ex-footer">
          <span className="ex-footer-copy">© 2026 Nikxname · Explore</span>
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
      </motion.div>

      <WorkStage
        work={selected}
        works={theatreWorks ?? works}
        onClose={() => {
          setSelected(null);
          setTheatreWorks(null);
        }}
        onNavigate={setSelected}
        onSeriesShift={shiftSeries}
        onRandom={openRandomInTheatre}
      />
    </>
  );
}

function preloadImage(url: string): Promise<boolean> {
  if (!url) return Promise.resolve(false);
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = url;
  });
}

/**
 * Soft progressive load for the landing frame:
 * paint LQIP first, then crossfade HD (Cloudflare resize on assets.nikxart.xyz).
 */
function FeatureFrameMedia({
  work,
  onRatio,
}: {
  work: ExploreWork;
  onRatio: (width: number, height: number) => void;
}) {
  const pair = useMemo(() => resolveFeatureMedia(work), [work]);
  const [vp, setVp] = useState(1200);
  useEffect(() => {
    const sync = () => setVp(frameHdWidth(window.innerWidth));
    sync();
    window.addEventListener('resize', sync, { passive: true });
    return () => window.removeEventListener('resize', sync);
  }, []);
  const hdSrc = pair.isGif ? pair.hd : optimizeAssetUrl(pair.hd, { width: vp, quality: 84 });
  const [displaySrc, setDisplaySrc] = useState(pair.lqip);
  const [hdReady, setHdReady] = useState(pair.lqip === hdSrc);

  useEffect(() => {
    setDisplaySrc(pair.lqip);
    setHdReady(pair.lqip === hdSrc);
    if (pair.lqip === hdSrc) return;

    let cancelled = false;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (cancelled) return;
      setDisplaySrc(hdSrc);
      setHdReady(true);
    };
    img.onerror = () => {
      if (cancelled) return;
      setHdReady(true);
    };
    img.src = hdSrc;
    return () => {
      cancelled = true;
    };
  }, [pair.lqip, hdSrc, work.id]);

  return (
    <img
      key={work.id}
      className={`ex-feature-img${pair.isGif ? ' is-gif' : ''}${hdReady ? ' is-hd' : ' is-lqip'}`}
      src={displaySrc}
      alt={work.title}
      decoding="async"
      fetchPriority="high"
      sizes="(max-width: 820px) 92vw, min(1100px, 70vw)"
      onLoad={(event) => {
        const img = event.currentTarget;
        if (img.naturalWidth > 0 && img.naturalHeight > 0) onRatio(img.naturalWidth, img.naturalHeight);
      }}
    />
  );
}

/** Subtle TL→BR cascading pixel veil when the featured work changes */
/** Fewer cells = cheaper paint; still reads as a cascade */
const PIXEL_COLS = 12;
const PIXEL_ROWS = 8;

function PixelCascadeSweep() {
  const cells = useMemo(() => {
    const list: { i: number; col: number; row: number }[] = [];
    for (let row = 0; row < PIXEL_ROWS; row++) {
      for (let col = 0; col < PIXEL_COLS; col++) {
        list.push({ i: row * PIXEL_COLS + col, col, row });
      }
    }
    return list;
  }, []);

  return (
    <div className="ex-pixel-sweep" aria-hidden="true">
      {cells.map((c) => (
        <span
          key={c.i}
          className="ex-pixel-cell"
          style={
            {
              ['--px-col' as string]: c.col,
              ['--px-row' as string]: c.row,
              ['--px-diag' as string]: c.col + c.row,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}


