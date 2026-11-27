import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/router';
import { EXPLORE_ORIGIN, LIVE_DROP, liveDropOpen } from '../config/liveDrop';

export function useLiveDrop(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const tick = () => setOpen(liveDropOpen());
    tick();
    const start = Date.parse(LIVE_DROP.start);
    const end = Date.parse(LIVE_DROP.end);
    const now = Date.now();
    const at = now < start ? start : now < end ? end : 0;
    const wait = at ? at - now : 0;
    const arm = wait > 0 ? window.setTimeout(tick, wait + 200) : 0;
    const id = window.setInterval(tick, 30_000);
    return () => {
      window.clearTimeout(arm);
      window.clearInterval(id);
    };
  }, []);
  return open;
}

export function LivePill({ variant }: { variant: 'house' | 'explore' }) {
  const open = useLiveDrop();
  const [current, setCurrent] = useState(false);
  useEffect(() => {
    const path = window.location.pathname.replace(/\/$/, '') || '/';
    setCurrent(path === LIVE_DROP.href);
  }, []);
  if (!open) return null;
  const cls = variant === 'house' ? 'nav-live is-live' : 'ex-nav-live is-live';
  const dot = variant === 'house' ? 'nav-live-dot' : 'ex-nav-live-dot';
  const body = (
    <>
      <span className={dot} aria-hidden="true" />
      {LIVE_DROP.label}
    </>
  );
  if (current) {
    return (
      <span className={cls} aria-current="page">
        {body}
      </span>
    );
  }
  const href = variant === 'house' ? `${EXPLORE_ORIGIN}${LIVE_DROP.href}` : LIVE_DROP.href;
  return (
    <a className={cls} href={href}>
      {body}
    </a>
  );
}

/** Drops the shared pill into whatever header is on the page. */
export function LivePillSlot({ variant }: { variant: 'house' | 'explore' }) {
  const router = useRouter();
  const [node, setNode] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const place = () => {
      const sel = variant === 'house' ? '.nav-right' : '.ex-nav-right';
      const right = document.querySelector(sel);
      if (!right) {
        setNode(null);
        return;
      }
      const found = right.querySelector(':scope > .live-pill-slot');
      const slot = found instanceof HTMLElement ? found : document.createElement('span');
      if (slot !== found) {
        slot.className = 'live-pill-slot';
        right.insertBefore(slot, right.firstChild);
      }
      setNode(slot);
    };
    place();
    router.events.on('routeChangeComplete', place);
    return () => router.events.off('routeChangeComplete', place);
  }, [router, variant]);
  if (!node) return null;
  return createPortal(<LivePill variant={variant} />, node);
}
