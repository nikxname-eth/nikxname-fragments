import type { ExploreWork } from '../config/catalog';
import { getVoidSectionLabel, type VoidSubgroup } from '../lib/chainWorks';
import { imageAlt } from '../lib/content';
import { hangFor } from '../lib/hang';
import { catalogueThumbUrl, stillMasterUrl } from '../lib/mediaUrl';
import { getFeatureCacheUrl } from '../lib/previews';
import { WorkCard } from './WorkCard';

const HANG_WIDTHS = [480, 800, 1200, 1600, 2000];
const HERO_SIZES = '(max-width: 1180px) 100vw, 1180px';

type Props = {
  works: ExploreWork[];
  activeId?: string;
  onSelect: (work: ExploreWork) => void;
};

function hangSrcSet(url: string, masterW: number) {
  const parts = HANG_WIDTHS.filter((w) => w < masterW).map(
    (w) => `/cdn-cgi/image/width=${w},quality=80,format=auto,fit=scale-down${url} ${w}w`,
  );
  parts.push(`${url} ${masterW}w`);
  return parts.join(', ');
}

function titleKey(w: ExploreWork) {
  return w.title.trim().toLowerCase().replace(/\s+/g, ' ');
}

function splitArtworks(works: ExploreWork[]) {
  const intoVoid = works.find((w) => titleKey(w) === 'into the void') ?? works[0] ?? null;
  const abyss = works.find((w) => titleKey(w) === 'into the abyss') ?? null;
  const middle = works.filter((w) => w.id !== intoVoid?.id && w.id !== abyss?.id);
  return { intoVoid, middle, abyss };
}

function heroSrc(work: ExploreWork) {
  const cached =
    work.seriesId && work.id ? getFeatureCacheUrl(work.seriesId, work.id) : null;
  const base = cached || work.coverUrl || stillMasterUrl(work) || work.originCoverUrl || '';
  return catalogueThumbUrl(base, 1000) || base;
}

function heroFallback(work: ExploreWork) {
  return work.coverUrl || work.originCoverUrl || stillMasterUrl(work) || '';
}

function VoidBanner({
  work,
  hangId,
  onSelect,
}: {
  work: ExploreWork;
  hangId: string;
  onSelect: (w: ExploreWork) => void;
}) {
  const entry = hangFor(hangId);
  const sharp = entry && !entry.small ? entry : null;
  const src = sharp?.url || heroSrc(work);
  return (
    <div className="ex-void-hero sn-wall sn-band">
      <i className="sn-lamp" aria-hidden="true" />
      <h4 className="ex-void-hero-title">{work.title}</h4>
      <button
        type="button"
        className="ex-void-hero-frame exh-frame"
        onClick={() => onSelect(work)}
        aria-label={`Open ${work.title} in Theatre`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={imageAlt(hangId)}
          srcSet={sharp ? hangSrcSet(sharp.url, sharp.w) : undefined}
          sizes={sharp ? HERO_SIZES : undefined}
          width={sharp ? sharp.w : undefined}
          height={sharp ? sharp.h : undefined}
          decoding="async"
          loading="lazy"
          onError={(e) => {
            const img = e.currentTarget;
            if (img.getAttribute('srcset')) {
              img.removeAttribute('srcset');
              img.removeAttribute('sizes');
              return;
            }
            const next = heroFallback(work);
            if (next && img.src !== next) img.src = next;
            else img.onerror = null;
          }}
        />
      </button>
      <div className="sn-under">
        <div>
          <p className="exh-plaque-t">{work.title}</p>
          <button type="button" className="exh-plaque-go" onClick={() => onSelect(work)}>
            Open in Theatre ›
          </button>
        </div>
      </div>
    </div>
  );
}

function VoidGroup({
  group,
  works,
  activeId,
  onSelect,
}: {
  group: Exclude<VoidSubgroup, 'artwork'>;
  works: ExploreWork[];
  activeId?: string;
  onSelect: (work: ExploreWork) => void;
}) {
  if (!works.length) return null;
  const feature = group === 'flutter-editions' ? works[0] : null;
  const gridWorks = feature ? works.slice(1) : works;
  return (
    <section
      className={group === 'guardians' ? 'ex-section ex-void-guardians' : 'ex-section'}
      aria-label={getVoidSectionLabel(group)}
    >
      <div className="ex-section-head">
        <h3 className="ex-section-title">{getVoidSectionLabel(group)}</h3>
        <span className="ex-section-count">{works.length}</span>
      </div>
      {feature ? (
        <div className="ex-void-feature">
          <button
            type="button"
            className={`ex-afb-eye${activeId === feature.id ? ' is-active' : ''}`}
            onClick={() => onSelect(feature)}
            aria-label={`Open ${feature.title} in Theatre`}
          >
            <span className="ex-afb-eye-mat">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={heroSrc(feature)}
                alt={imageAlt(feature.id)}
                decoding="async"
                loading="lazy"
                onError={(e) => {
                  const img = e.currentTarget;
                  const next = heroFallback(feature);
                  if (next && img.src !== next) img.src = next;
                  else img.onerror = null;
                }}
              />
            </span>
          </button>
        </div>
      ) : null}
      {gridWorks.length ? (
        <div className="ex-grid ex-grid--void3">
          {gridWorks.map((work, i) => (
            <WorkCard
              key={work.id}
              work={work}
              index={i}
              isActive={activeId === work.id}
              onSelect={onSelect}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}

export function VoidCollection({ works, activeId, onSelect }: Props) {
  const artwork = works.filter((w) => (w.voidSubgroup ?? 'artwork') === 'artwork');
  const flutter = works.filter((w) => w.voidSubgroup === 'flutter-editions');
  const guardians = works.filter((w) => w.voidSubgroup === 'guardians');
  const art = splitArtworks(artwork);
  return (
    <>
      <section className="ex-section ex-void-art" aria-label="Artworks">
        {art.intoVoid ? (
          <VoidBanner work={art.intoVoid} hangId="the-void-1" onSelect={onSelect} />
        ) : null}
        <div className="ex-grid ex-grid--void3">
          {art.middle.map((work, i) => (
            <WorkCard
              key={work.id}
              work={work}
              index={i}
              isActive={activeId === work.id}
              onSelect={onSelect}
            />
          ))}
        </div>
        {art.abyss ? (
          <VoidBanner work={art.abyss} hangId="the-void-56" onSelect={onSelect} />
        ) : null}
      </section>
      <details className="ex-would-drawer exh-drawer ex-void-drawer">
        <summary>Flutter & Guardians</summary>
        <VoidGroup group="flutter-editions" works={flutter} activeId={activeId} onSelect={onSelect} />
        <VoidGroup group="guardians" works={guardians} activeId={activeId} onSelect={onSelect} />
      </details>
    </>
  );
}
