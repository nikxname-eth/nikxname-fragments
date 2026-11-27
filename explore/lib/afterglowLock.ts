import { useEffect, useState } from 'react';
import { AFTERGLOW_UNLOCK_UTC } from '../config/burnout';
import { afterglowIsOpen, setAfterglowRevealed } from './afterglowGate';
import { nextReleaseIn } from './release';

const UNLOCK_MS = Date.parse(AFTERGLOW_UNLOCK_UTC);

let offset = 0;
let started = false;
let timer = 0;
const listeners = new Set<() => void>();

export function afterglowNow(): number {
  return Date.now() + offset;
}

function notify() {
  listeners.forEach((listener) => listener());
}

function publish(open: boolean) {
  if (afterglowIsOpen() === open) return;
  setAfterglowRevealed(open);
  notify();
}

function arm(now: number) {
  window.clearTimeout(timer);
  const waits: number[] = [];
  if (now < UNLOCK_MS) waits.push(UNLOCK_MS - now);
  const releaseWait = nextReleaseIn(now);
  if (releaseWait != null) waits.push(releaseWait);
  if (!waits.length) return;
  const wait = Math.min(...waits);
  timer = window.setTimeout(() => {
    const at = afterglowNow();
    const before = afterglowIsOpen();
    publish(at >= UNLOCK_MS);
    if (afterglowIsOpen() === before) notify();
    arm(at);
  }, Math.min(Math.max(wait, 0) + 50, 2_147_000_000));
}

export function subscribeAfterglow(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function ensureClock() {
  if (started || typeof window === 'undefined') return;
  started = true;
  let pulse = 0;
  const sync = () => {
    const at = afterglowNow();
    publish(at >= UNLOCK_MS);
    arm(at);
  };
  const boot = (serverOffset: number) => {
    offset = serverOffset;
    if (process.env.NODE_ENV !== 'production') {
      const raw = new URLSearchParams(window.location.search).get('__now');
      const fixed = raw ? Date.parse(raw) : NaN;
      if (Number.isFinite(fixed)) offset = fixed - Date.now();
    }
    sync();
    pulse = window.setInterval(sync, 30_000);
  };
  fetch('/api/catalogue', { cache: 'no-store' })
    .then((res) => {
      const header = res.headers.get('date');
      const server = header ? Date.parse(header) : NaN;
      boot(Number.isFinite(server) ? server - Date.now() : 0);
    })
    .catch(() => boot(0));
  window.addEventListener('pagehide', () => {
    window.clearTimeout(timer);
    window.clearInterval(pulse);
  });
}

/** False on the server and on the first client render, so the locked HTML hydrates. */
export function useAfterglowUnlocked(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    ensureClock();
    setOpen(afterglowIsOpen());
    return subscribeAfterglow(() => setOpen(afterglowIsOpen()));
  }, []);
  return open;
}

/** Changes when the next releaseAt is reached, so lists rebuild on that clock. */
export function useReleaseTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    ensureClock();
    return subscribeAfterglow(() => setTick((n) => n + 1));
  }, []);
  return tick;
}
