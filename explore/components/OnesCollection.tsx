import { useEffect, useRef, useState } from 'react';
import { getSeriesById, type ExploreWork } from '../config/catalog';
import {
  BLOCK_BLIP,
  BLOCK_PANELS,
  BLOCK_WORK_TITLE,
  blockPanelRevealed,
} from '../config/on-the-block';
import { workAlt } from '../lib/content';
import { catalogueThumbUrl, isVideoWork, stillMasterUrl } from '../lib/mediaUrl';
import { requestVoicesSet, voicesPanelLabel } from '../lib/voicesWorks';
import { getFeatureCacheItems } from '../lib/previews';

type Props = {
  works: ExploreWork[];
  activeId?: string;
  onSelect: (work: ExploreWork) => void;
};

function artworkAlt(work: ExploreWork): string {
  const collection = work.collectionLabel || getSeriesById(work.seriesId)?.label || 'Nikxname';
  return workAlt(work, `${work.title}, from ${collection}, by Nikxname`);
}

export function hangStill(work: ExploreWork) {
  const cached = getFeatureCacheItems().find(
    (item) => item.seriesId === work.seriesId && item.workId === work.id,
  )?.featureUrl;
  const base =
    cached || work.originCoverUrl || stillMasterUrl(work) || work.coverUrl || '';
  if (/\.gif(\?|$)/i.test(base)) return base;
  return catalogueThumbUrl(base, 1800) || base;
}

function hangFallback(work: ExploreWork) {
  return work.originCoverUrl || work.coverUrl || stillMasterUrl(work) || '';
}

const VOICES_ORDER = ['one-of-ones-7', 'one-of-ones-6', 'one-of-ones-5'];

function OnesHang({
  work,
  isActive,
  onSelect,
  frameClass,
  caption,
  indexLabel,
}: {
  work: ExploreWork;
  isActive?: boolean;
  onSelect: (w: ExploreWork) => void;
  frameClass?: string;
  caption?: string;
  indexLabel?: string;
}) {
  const frameRef = useRef<HTMLButtonElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [quiet, setQuiet] = useState(false);
  const [inView, setInView] = useState(false);
  const [armed, setArmed] = useState(false);
  const still = hangStill(work);
  const video = !quiet && isVideoWork(work) ? work.mediaUrl : undefined;

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setQuiet(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), {
      threshold: 0.28,
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (inView && video) setArmed(true);
  }, [inView, video]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (inView) v.play().catch(() => {});
    else v.pause();
  }, [inView, armed, video]);

  const frame = (
      <button
        ref={frameRef}
        type="button"
        className={`${frameClass || 'ex-ones-hang-frame exh-frame'}${isActive ? ' is-active' : ''}`}
        onClick={() => onSelect(work)}
        aria-label={`Observe ${caption || work.title}`}
      >
        {video ? (
          // eslint-disable-next-line jsx-a11y/media-has-caption
          <video
            ref={videoRef}
            src={armed ? video : undefined}
            poster={still}
            muted
            loop
            playsInline
            preload="metadata"
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={still}
            alt={artworkAlt(work)}
            decoding="async"
            loading="lazy"
            onError={(e) => {
              const img = e.currentTarget;
              const next = hangFallback(work);
              if (next && img.src !== next) img.src = next;
              else img.onerror = null;
            }}
          />
        )}
        {indexLabel ? <em>{indexLabel}</em> : null}
        {caption ? <span>{caption}</span> : null}
      </button>
  );

  if (frameClass) return frame;
  return <article className="ex-ones-hang">{frame}</article>;
}

function VoicesTriptych({
  works,
  activeId,
  onSelect,
}: Props) {
  const ordered = VOICES_ORDER.map((id) => works.find((w) => w.id === id)).filter(
    (w): w is ExploreWork => Boolean(w),
  );
  if (!ordered.length) return null;

  const openSet = () => {
    const first = ordered[0];
    if (!first) return;
    requestVoicesSet();
    onSelect(first);
  };

  return (
    <section className="ex-voices-hang sn-wall sn-band" aria-label="Voices Of Time">
      <div className="ex-section-head">
        <h2 className="ex-section-title">{BLOCK_WORK_TITLE}</h2>
      </div>
      <p className="ex-afb-will-sub">{BLOCK_BLIP}</p>
      <div className="ex-voices-row">
        {ordered.map((work, i) => {
          const panel = BLOCK_PANELS[i];
          const open = panel ? blockPanelRevealed(panel) : true;
          return (
            <div className="ex-voices-slot" key={work.id}>
              <i className="sn-lamp" aria-hidden="true" />
              <OnesHang
                work={work}
                isActive={activeId === work.id}
                onSelect={onSelect}
                frameClass="ex-voices-cell exh-frame"
                caption={open ? voicesPanelLabel(i) : 'Unrevealed'}
              />
            </div>
          );
        })}
      </div>
      <div className="sn-under">
        <div>
          <p className="exh-plaque-t">{BLOCK_WORK_TITLE}</p>
          <p className="ex-afb-will-note">{BLOCK_BLIP}</p>
          <button type="button" className="exh-plaque-go" onClick={openSet}>
            View all three ›
          </button>
        </div>
      </div>
    </section>
  );
}

function OnesDesk({ works, activeId, onSelect }: Props) {
  const [picked, setPicked] = useState(works[0]?.id ?? '');
  const work = works.find((w) => w.id === picked) ?? works[0];
  if (!work) return null;

  return (
    <section className="ex-ones-desk" aria-label="1 of 1">
      <div className="sn-wall sn-band ex-ones-wall">
        <i className="sn-lamp" aria-hidden="true" />
        <OnesHang
          key={work.id}
          work={work}
          isActive={activeId === work.id}
          onSelect={onSelect}
        />
        <p className="ex-ones-hint">Observe</p>
      </div>
      <div className="ex-ones-pick">
      <h2 className="ex-ones-hang-title">{work.title}</h2>
      <div className="ex-ones-minis" role="tablist" aria-label="Choose a work">
        {works.map((item) => {
          const thumb = catalogueThumbUrl(item.coverUrl, 480) || item.coverUrl;
          const on = item.id === work.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={on}
              className={`ex-ones-mini${on ? ' is-on' : ''}`}
              onClick={() => setPicked(item.id)}
            >
              <span className="ex-ones-mini-frame">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumb} alt={artworkAlt(item)} decoding="async" />
              </span>
              <span className="ex-ones-mini-name">{item.title}</span>
            </button>
          );
        })}
      </div>
      </div>
    </section>
  );
}

export function OnesCollection({ works, activeId, onSelect }: Props) {
  const voices = works.filter((w) => VOICES_ORDER.includes(w.id));
  const rest = works.filter((w) => !VOICES_ORDER.includes(w.id));
  return (
    <>
      {rest.length ? (
        <OnesDesk works={rest} activeId={activeId} onSelect={onSelect} />
      ) : null}
      <VoicesTriptych works={voices} activeId={activeId} onSelect={onSelect} />
    </>
  );
}
