import { useEffect, useRef } from 'react';

/** How long a sitting holds one work, or one hang, before the next. */
export const SIT_MS = 50_000;

type Props = {
  active: boolean;
  held?: boolean;
  token: string;
  onDone: () => void;
};

/** A hairline under the bar. It shortens toward the right, and the next work arrives as it goes. */
export function SitLine({ active, held = false, token, onDone }: Props) {
  const bar = useRef<HTMLSpanElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const remain = useRef(SIT_MS);

  useEffect(() => {
    remain.current = SIT_MS;
    if (bar.current) bar.current.style.transform = 'scaleX(1)';
  }, [token]);

  useEffect(() => {
    if (!active || held) return;
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const delta = Math.min(80, now - last);
      last = now;
      remain.current = Math.max(0, remain.current - delta);
      if (bar.current) bar.current.style.transform = `scaleX(${remain.current / SIT_MS})`;
      if (remain.current <= 0) {
        done.current();
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [active, held, token]);

  if (!active) return null;
  return (
    <div className={`ex-sit-line${held ? ' is-held' : ''}`} aria-hidden>
      <span ref={bar} />
    </div>
  );
}
