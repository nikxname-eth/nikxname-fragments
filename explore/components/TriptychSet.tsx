import { useEffect, useRef, useState } from 'react';

export type SetCell = {
  src: string;
  poster?: string;
  label: string;
  video?: boolean;
};

type Orient = { lock?: (type: string) => Promise<void>; unlock?: () => void };

function orientation(): Orient | null {
  if (typeof screen === 'undefined') return null;
  return screen.orientation as Orient;
}

export function SquaresIcon() {
  return (
    <svg className="ex-theatre-save-icon ex-set-toggle-icon" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
      <rect x="1.5" y="8" width="5.5" height="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <rect x="9.25" y="8" width="5.5" height="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <rect x="17" y="8" width="5.5" height="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function TriptychSet({
  cells,
  look,
  onPick,
}: {
  cells: SetCell[];
  look?: boolean;
  onPick: (index: number) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const vids = useRef<(HTMLVideoElement | null)[]>([]);
  const [paused, setPaused] = useState(false);
  const [canFs, setCanFs] = useState(false);
  const moving = cells.some((cell) => cell.video);

  useEffect(() => {
    setCanFs(
      typeof document !== 'undefined' &&
        document.fullscreenEnabled &&
        typeof document.documentElement.requestFullscreen === 'function',
    );
  }, []);

  useEffect(() => {
    const onFs = () => {
      if (document.fullscreenElement) return;
      try {
        orientation()?.unlock?.();
      } catch {
        /* ignore */
      }
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    if (!moving) return;
    const nodes = vids.current.filter((v): v is HTMLVideoElement => Boolean(v));
    nodes.forEach((v) => {
      try {
        v.currentTime = 0;
      } catch {
        /* not ready */
      }
      v.play().catch(() => {});
    });
    return () => nodes.forEach((v) => v.pause());
  }, [moving, cells]);

  const togglePlay = () => {
    const nodes = vids.current.filter((v): v is HTMLVideoElement => Boolean(v));
    if (paused) {
      nodes.forEach((v) => v.play().catch(() => {}));
      setPaused(false);
      return;
    }
    nodes.forEach((v) => v.pause());
    setPaused(true);
  };

  const goFull = () => {
    const overlay = rootRef.current?.closest('.ex-theatre, .ex-look');
    if (!(overlay instanceof HTMLElement) || !overlay.requestFullscreen) return;
    overlay
      .requestFullscreen()
      .then(() => orientation()?.lock?.('landscape'))
      .catch(() => {});
  };

  return (
    <div ref={rootRef} className={`ex-set${look ? ' is-look' : ''}`}>
      <p className="ex-set-rotate">
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
          <path
            d="M5 8.5A7 7 0 0 1 17.2 6.2M19 15.5A7 7 0 0 1 6.8 17.8"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <path d="M16 3.5 18 6.2 15.2 7.6M8 20.5 6 17.8 8.8 16.4" fill="currentColor" />
        </svg>
        Rotate for the full set
      </p>
      <div className="ex-set-row">
        {cells.map((cell, i) => (
          <button
            key={cell.label}
            type="button"
            className="ex-set-cell"
            aria-label={cell.label}
            onClick={() => onPick(i)}
          >
            <span className="ex-arrange-frame">
              <span className="ex-arrange-mat">
                {cell.video ? (
                  // eslint-disable-next-line jsx-a11y/media-has-caption
                  <video
                    ref={(n) => {
                      vids.current[i] = n;
                    }}
                    src={cell.src}
                    poster={cell.poster}
                    muted
                    loop
                    playsInline
                    preload="none"
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={cell.src} alt="" decoding="async" />
                )}
              </span>
            </span>
          </button>
        ))}
      </div>
      <div className="ex-set-bar">
        {moving ? (
          <button type="button" className="ex-set-play" onClick={togglePlay}>
            {paused ? 'Play all' : 'Pause all'}
          </button>
        ) : null}
        {canFs ? (
          <button type="button" className="ex-set-full" onClick={goFull}>
            Full screen
          </button>
        ) : null}
      </div>
    </div>
  );
}
