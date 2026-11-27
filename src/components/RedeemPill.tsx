import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/router';
import { useAfterglowUnlocked } from '../../explore/lib/afterglowLock';

const EXPLORE_ORIGIN = 'https://explore.nikxart.xyz';
const HREF = '/redeem';
const LOCK_LABEL = 'Soon.. burn one, redeem one. Tuesday at 7 PM ET';
const LIVE_LABEL = 'Redeem.. burn one Burnout, redeem one Afterglow. Live now';

/** Quiet header pill for the redeem teaser. Not the closed mint pill. */
export function RedeemPill({ variant }: { variant: 'house' | 'explore' }) {
  const open = useAfterglowUnlocked();
  const router = useRouter();
  const path = (router.asPath || '/').split('?')[0].split('#')[0].replace(/\/$/, '') || '/';
  const current = variant === 'explore' && path === HREF;
  const quiet = open ? 'is-live' : 'is-quiet';
  const cls = variant === 'house' ? `nav-live ${quiet}` : `ex-nav-live ${quiet}`;
  const dot = variant === 'house' ? 'nav-live-dot' : 'ex-nav-live-dot';
  const body = (
    <>
      <span className={dot} aria-hidden="true" />
      <span>{open ? 'Redeem' : 'Soon'}</span>
    </>
  );
  if (current) {
    return (
      <span className={cls} aria-current="page" aria-label={open ? LIVE_LABEL : LOCK_LABEL}>
        {body}
      </span>
    );
  }
  const href = variant === 'house' ? `${EXPLORE_ORIGIN}${HREF}` : HREF;
  return (
    <a className={cls} href={href} aria-label={open ? LIVE_LABEL : LOCK_LABEL}>
      {body}
    </a>
  );
}

/** Drops the redeem pill into whatever header is on the page. */
export function RedeemPillSlot({ variant }: { variant: 'house' | 'explore' }) {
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
  return createPortal(<RedeemPill variant={variant} />, node);
}
