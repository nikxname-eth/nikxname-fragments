import type { ExploreWork } from '../config/catalog';
import { imageAlt } from '../lib/content';
import { WOULD_IT_PANEL_A, WOULD_IT_PANEL_B, WOULD_IT_PANEL_C } from '../config/would-it';

const PUZZLING_EYE_GIF =
  'https://assets.nikxart.xyz/explore/media/a-familiar-burn/puzzling-eye.gif';

type EyeProps = {
  work: ExploreWork;
  isActive?: boolean;
  onOpen: (work: ExploreWork) => void;
};

export function AfbPuzzlingEye({ work, isActive, onOpen }: EyeProps) {
  const gif =
    (work.originCoverUrl && /\.gif(\?|$)/i.test(work.originCoverUrl) && work.originCoverUrl) ||
    (work.coverUrl && /\.gif(\?|$)/i.test(work.coverUrl) && work.coverUrl) ||
    PUZZLING_EYE_GIF;

  return (
    <section className="ex-afb-prelude exh-pair exh-pair--eye" aria-label="Puzzling Eye">
      <div className="exh-hang">
        <button
          type="button"
          className={`ex-afb-eye${isActive ? ' is-active' : ''}`}
          onClick={() => onOpen(work)}
          aria-label="Open Puzzling Eye in the Theatre"
        >
          <span className="ex-afb-eye-mat">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={gif} alt={imageAlt('puzzling-eye')} loading="lazy" decoding="async" />
          </span>
        </button>
      </div>
      <aside className="exh-plaque">
        <p className="exh-plaque-t">Puzzling Eye</p>
        <button type="button" className="exh-plaque-go" onClick={() => onOpen(work)}>
          Open in Theatre ›
        </button>
      </aside>
    </section>
  );
}

export function AfbWillIt() {
  return (
    <section className="ex-afb-will sn-wall sn-band" aria-label="Will It">
      <i className="sn-lamp" aria-hidden="true" />
      <div className="ex-afb-will-wall">
        <div className="ex-afb-will-row">
          <a
            className="ex-afb-will-cell exh-frame"
            href="/will-it?view=set"
            aria-label="Will It.. Panel 01: see all three panels together"
          >
            <span className="ex-afb-will-mat">
              <img src={WOULD_IT_PANEL_A} alt={imageAlt('will-it-01')} loading="lazy" decoding="async" />
              <em>01</em>
            </span>
          </a>
          <a
            className="ex-afb-will-cell exh-frame"
            href="/will-it?view=set"
            aria-label="Will It.. Panel 02: see all three panels together"
          >
            <span className="ex-afb-will-mat">
              <img src={WOULD_IT_PANEL_B} alt={imageAlt('will-it-02')} loading="lazy" decoding="async" />
              <em>02</em>
            </span>
          </a>
          <a
            className="ex-afb-will-cell exh-frame"
            href="/will-it?view=set"
            aria-label="Will It.. Panel 03: see all three panels together"
          >
            <span className="ex-afb-will-mat">
              <img src={`${WOULD_IT_PANEL_C}?v=open`} alt={imageAlt('will-it-03')} loading="lazy" decoding="async" />
              <em>03</em>
            </span>
          </a>
        </div>
      </div>
      <div className="sn-under is-row">
        <div>
          <p className="exh-plaque-t">Will It..</p>
          <p className="ex-afb-will-note">Three frames, hung as a set.</p>
          <a className="exh-plaque-go" href="https://explore.nikxart.xyz/will-it">
            Look Closer ›
          </a>
        </div>
      </div>
    </section>
  );
}
