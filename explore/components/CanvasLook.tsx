import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { lookStages, type LookStages } from '../lib/mediaUrl';
import { SquaresIcon, TriptychSet } from './TriptychSet';

type View = { x: number; y: number; scale: number };
type Pt = { x: number; y: number };

type Props = {
  src: string;
  alt: string;
  title?: string;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  nav?: ReactNode;
  hint?: string;
  poster?: string;
  /** Will It.. only. Absent on every other look viewer. */
  setView?: {
    start?: boolean;
    sources: string[];
    labels: string[];
    onPick: (index: number) => void;
  };
  /** The Ladies only. Absent on Theatre and every other look. */
  ladies?: boolean;
  from?: { left: number; top: number; width: number; height: number } | null;
  /** Hung works in the current Ladies room. Absent everywhere else. */
  picks?: { id: string; src: string; label: string; spoken: string }[];
  /** Arrow stride for the mini-grid. Grand is 4. Single rooms stay 5. */
  pickCols?: number;
  activeId?: string;
  onPick?: (id: string) => void;
  /** Grand salon wall is open over this look. */
  wallOpen?: boolean;
};

function prefersReduced() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function stagesFor(src: string): LookStages | null {
  if (isVideoSrc(src)) return null;
  return lookStages(src);
}

function isVideoSrc(src: string) {
  return /\.(mp4|webm|mov)(\?|$)/i.test(src);
}

/** Theatre moulding around a Ladies still: 1px border, 15/14/15/16 frame pad, 8px mat. */
const LADY_FRAME_X = 48;
const LADY_FRAME_Y = 48;
const LADY_FRAME_LEFT = 24;
const LADY_FRAME_TOP = 23;
const GRAND_HEADS = ['Ivy', 'Sophie', 'Nina', 'Ava'];
const GRAND_ROWS = ['Blanc', 'Mono', 'Blush', 'Rouge', 'Noir'];
const ZOOM_SLIDER_KEYS = new Set([
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
  'Home', 'End', 'PageUp', 'PageDown', '+', '-', '=',
]);

function dist(a: Pt, b: Pt) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function mid(a: Pt, b: Pt): Pt {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

type Cover = { url: string; w: number; h: number; scale: number };

export function CanvasLook({ src, alt, title, onClose, onPrev, onNext, nav, hint, poster, setView: triptych, ladies = false, from = null, picks, pickCols = 5, activeId, onPick, wallOpen = false }: Props) {
  const [setOn, setSetOn] = useState(Boolean(triptych?.start));
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const video = isVideoSrc(src);
  const viewRef = useRef<View>({ x: 0, y: 0, scale: 1 });
  const ptsRef = useRef(new Map<number, Pt>());
  const pinchRef = useRef<{ dist: number; view: View } | null>(null);
  const dragRef = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const swipeRef = useRef<{ x: number; y: number; fit: boolean } | null>(null);
  const stages = stagesFor(src);
  const stepped = Boolean(stages);
  const [view, setView] = useState<View>(viewRef.current);
  const [loaded, setLoaded] = useState(false);
  const [fitScale, setFitScale] = useState(0.2);
  const [nat, setNat] = useState({ w: 5000, h: 5000 });
  const [shown, setShown] = useState(() => stagesFor(src)?.fit || src);
  const [cover, setCover] = useState<Cover | null>(null);
  const [coverOn, setCoverOn] = useState(false);
  const [fullWait, setFullWait] = useState(false);
  const [armed, setArmed] = useState(false);
  const [opening, setOpening] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const [viewsOpen, setViewsOpen] = useState(true);
  const [picksOpen, setPicksOpen] = useState(false);
  const [pinchDone, setPinchDone] = useState(false);
  const [pinchOn] = useState(() => {
    if (!ladies || typeof sessionStorage === 'undefined') return false;
    try {
      if (sessionStorage.getItem('ladies-observe-pinch')) return false;
      sessionStorage.setItem('ladies-observe-pinch', '1');
      return true;
    } catch {
      return false;
    }
  });
  const natRef = useRef(nat);
  const holdFit = useRef(false);
  const fullAsked = useRef(false);
  const midAsked = useRef(false);
  const coverRef = useRef<Cover | null>(null);
  const grew = useRef(false);
  const skipGrow = useRef(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const pickTriggerRef = useRef<HTMLButtonElement>(null);
  const pickPopRef = useRef<HTMLDivElement>(null);
  const quietTimer = useRef(0);
  const fullWaitRef = useRef(false);
  const fullWRef = useRef(5120);
  const wantFullStop = useRef(false);
  const workToken = useRef(0);
  const fullAttempts = useRef(0);
  const fullRetryTimer = useRef(0);
  const fullImgRef = useRef<HTMLImageElement | null>(null);
  const requestFullRef = useRef<() => void>(() => {});
  const [userZoomed, setUserZoomed] = useState(false);
  const userZoomedRef = useRef(false);
  const [deferMid, setDeferMid] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(max-width: 720px), (max-height: 520px)').matches;
  });
  const noteUserZoom = useCallback(() => {
    userZoomedRef.current = true;
    setUserZoomed(true);
  }, []);
  const sliderHot = useRef(false);
  const sliderFocus = useRef(false);
  const sliderDrag = useRef(false);
  const sliderRef = useRef<HTMLInputElement>(null);
  const fullStopRef = useRef<() => void>(() => {});
  natRef.current = nat;
  coverRef.current = cover;
  fullWaitRef.current = fullWait;

  const commit = useCallback((next: View) => {
    viewRef.current = next;
    setView(next);
  }, []);

  const size = useCallback(() => {
    if (video) {
      const v = videoRef.current;
      return {
        nw: v?.videoWidth || nat.w,
        nh: v?.videoHeight || nat.h,
      };
    }
    const img = imgRef.current;
    return {
      nw: img?.naturalWidth || nat.w,
      nh: img?.naturalHeight || nat.h,
    };
  }, [nat.w, nat.h, video]);

  const fitView = useCallback((): View => {
    const stage = stageRef.current;
    const { nw, nh } = size();
    if (!stage || !nw) return viewRef.current;
    if (ladies) {
      const short = Math.min(stage.clientWidth, stage.clientHeight);
      const target = short * 0.87;
      const outerW = nw + LADY_FRAME_X;
      const outerH = nh + LADY_FRAME_Y;
      const s = Math.min(target / outerW, target / outerH, 1);
      return {
        x: (stage.clientWidth - outerW * s) / 2 + LADY_FRAME_LEFT * s,
        y: (stage.clientHeight - outerH * s) / 2 + LADY_FRAME_TOP * s,
        scale: s,
      };
    }
    const pad = 16;
    const s = Math.min((stage.clientWidth - pad) / nw, (stage.clientHeight - pad) / nh);
    return {
      x: (stage.clientWidth - nw * s) / 2,
      y: (stage.clientHeight - nh * s) / 2,
      scale: s,
    };
  }, [size, ladies]);

  const actualView = useCallback((): View => {
    const stage = stageRef.current;
    const { nw, nh } = size();
    if (!stage || !nw) return viewRef.current;
    return {
      x: (stage.clientWidth - nw) / 2,
      y: (stage.clientHeight - nh) / 2,
      scale: 1,
    };
  }, [size]);

  const readDpr = () => (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);

  const fitScaleOf = useCallback((nw: number, nh: number) => {
    const stage = stageRef.current;
    if (!stage || !nw || !nh) return fitScale;
    const short = Math.min(stage.clientWidth, stage.clientHeight);
    const target = short * 0.87;
    return Math.min(target / (nw + LADY_FRAME_X), target / (nh + LADY_FRAME_Y), 1);
  }, [fitScale]);

  /** Ladies 100%: one master pixel per device pixel, never below Fit. */
  const trueStop = useCallback((nw: number, nh: number) => {
    return Math.max(1 / readDpr(), fitScaleOf(nw, nh));
  }, [fitScaleOf]);

  const centreMaster = useCallback((nw: number, nh: number, s: number): View => {
    const stage = stageRef.current;
    if (!stage || !nw) return viewRef.current;
    return {
      x: (stage.clientWidth - nw * s) / 2,
      y: (stage.clientHeight - nh * s) / 2,
      scale: s,
    };
  }, []);

  const clampScale = useCallback(
    (s: number) => {
      const cap = ladies ? Math.max(1 / readDpr(), fitScale) : 2;
      return Math.min(cap, Math.max(fitScale * 0.98, s));
    },
    [fitScale, ladies],
  );

  const zoomAt = useCallback(
    (clientX: number, clientY: number, nextScale: number) => {
      if (ladies) wantFullStop.current = false;
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const cur = viewRef.current;
      const s = clampScale(nextScale);
      const k = s / cur.scale;
      commit({
        x: px - (px - cur.x) * k,
        y: py - (py - cur.y) * k,
        scale: s,
      });
    },
    [clampScale, commit, ladies],
  );

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (ladies && (picksOpen || wallOpen)) return;
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (setOn) return;
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        if (ladies) wantFullStop.current = false;
        commit(fitView());
        return;
      }
      if (e.key === '1') {
        e.preventDefault();
        if (ladies) {
          noteUserZoom();
          fullStopRef.current();
        } else commit(actualView());
        return;
      }
      const sliderTarget = e.target instanceof HTMLElement && e.target.dataset.zoom === 'ladies';
      if (sliderTarget && ZOOM_SLIDER_KEYS.has(e.key)) return;
      const zoomed = viewRef.current.scale > fitScale * 1.06;
      if (!zoomed) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          onPrev?.();
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          onNext?.();
        }
        return;
      }
      const step = 80;
      const pan = e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown';
      if (!pan) return;
      if (ladies) wantFullStop.current = false;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        commit({ ...viewRef.current, x: viewRef.current.x + step });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        commit({ ...viewRef.current, x: viewRef.current.x - step });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        commit({ ...viewRef.current, y: viewRef.current.y + step });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        commit({ ...viewRef.current, y: viewRef.current.y - step });
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose, onPrev, onNext, commit, fitView, actualView, fitScale, setOn, ladies, picksOpen, wallOpen, noteUserZoom]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 720px), (max-height: 520px)');
    const apply = () => setDeferMid(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  useEffect(() => () => {
    workToken.current += 1;
    window.clearTimeout(fullRetryTimer.current);
    if (fullImgRef.current) {
      fullImgRef.current.onload = null;
      fullImgRef.current.onerror = null;
      fullImgRef.current = null;
    }
  }, []);

  useEffect(() => {
    setLoaded(false);
    setArmed(false);
    fullAsked.current = false;
    midAsked.current = false;
    setFullWait(false);
    setCover(null);
    setCoverOn(false);
    setShown(stagesFor(src)?.fit || src);
    fullWRef.current = 5120;
    wantFullStop.current = false;
    userZoomedRef.current = false;
    workToken.current += 1;
    fullAttempts.current = 0;
    window.clearTimeout(fullRetryTimer.current);
    if (fullImgRef.current) {
      fullImgRef.current.onload = null;
      fullImgRef.current.onerror = null;
      fullImgRef.current = null;
    }
    setUserZoomed(false);
    if (grew.current) {
      skipGrow.current = true;
      setOpening(false);
    }
    viewRef.current = { x: 0, y: 0, scale: 1 };
    setView(viewRef.current);
  }, [src]);

  const beginCover = useCallback((url: string, w: number, h: number) => {
    const old = natRef.current;
    const cur = viewRef.current;
    const scale = old.w ? cur.scale * (old.w / w) : cur.scale;
    const next = { url, w, h, scale };
    coverRef.current = next;
    setCoverOn(false);
    setCover(next);
  }, []);

  const finishCover = useCallback(() => {
    const current = coverRef.current;
    if (!current) return;
    const fullUrl = stages?.full;
    const landingFull = Boolean(fullUrl && current.url === fullUrl);
    if (landingFull) fullWRef.current = current.w;
    holdFit.current = true;
    setNat({ w: current.w, h: current.h });
    if (ladies && wantFullStop.current && landingFull) {
      wantFullStop.current = false;
      commit(centreMaster(current.w, current.h, trueStop(current.w, current.h)));
    } else {
      commit({ x: viewRef.current.x, y: viewRef.current.y, scale: current.scale });
    }
    setShown(current.url);
    coverRef.current = null;
    setCover(null);
    setCoverOn(false);
    setFullWait(false);
  }, [commit, ladies, stages, centreMaster, trueStop]);

  useEffect(() => {
    if (!loaded || !stages || midAsked.current || fullAsked.current) return;
    if (ladies && opening) return;
    if (ladies && deferMid && !userZoomedRef.current) return;
    const mid = stages.mid;
    midAsked.current = true;
    let dead = false;
    const img = new Image();
    img.onload = () => {
      if (dead || fullAsked.current || !img.naturalWidth) return;
      beginCover(mid, img.naturalWidth, img.naturalHeight);
    };
    img.src = mid;
    return () => {
      dead = true;
    };
  }, [loaded, stages, beginCover, ladies, opening, deferMid, userZoomed]);

  const requestFull = useCallback(() => {
    if (!stages || shown === stages.full) return;
    if (fullAttempts.current >= 2) return;
    if (fullAsked.current) return;
    fullAttempts.current += 1;
    const attempt = fullAttempts.current;
    const token = workToken.current;
    const full = stages.full;
    fullAsked.current = true;
    setFullWait(true);
    const img = new Image();
    fullImgRef.current = img;
    img.onload = () => {
      if (token !== workToken.current) return;
      if (!img.naturalWidth) {
        setFullWait(false);
        return;
      }
      beginCover(full, img.naturalWidth, img.naturalHeight);
    };
    img.onerror = () => {
      if (token !== workToken.current) return;
      if (attempt < 2) {
        fullAsked.current = true;
        setFullWait(true);
        window.clearTimeout(fullRetryTimer.current);
        fullRetryTimer.current = window.setTimeout(() => {
          if (token !== workToken.current) return;
          fullAsked.current = false;
          requestFullRef.current();
        }, 1500);
        return;
      }
      setFullWait(false);
      fullAsked.current = true;
    };
    img.src = full;
  }, [stages, shown, beginCover]);

  useEffect(() => {
    if (!loaded || ladies) return;
    const next = fitView();
    setFitScale(next.scale);
    if (holdFit.current) {
      holdFit.current = false;
      setArmed(true);
      return;
    }
    commit(next);
    setArmed(true);
  }, [loaded, fitView, commit, ladies]);

  useLayoutEffect(() => {
    if (!loaded || !ladies) return;
    const next = fitView();
    setFitScale(next.scale);
    if (holdFit.current) {
      holdFit.current = false;
      setArmed(true);
      return;
    }
    if (skipGrow.current) {
      skipGrow.current = false;
      commit(next);
      setArmed(true);
      return;
    }
    if (!grew.current) {
      grew.current = true;
      const stage = stageRef.current;
      const { nw, nh } = size();
      if (!prefersReduced() && from && stage && nw && nh) {
        const box = stage.getBoundingClientRect();
        const s0 = Math.min(from.width / nw, from.height / nh, 1);
        commit({
          x: from.left - box.left + (from.width - nw * s0) / 2,
          y: from.top - box.top + (from.height - nh * s0) / 2,
          scale: s0,
        });
        setOpening(true);
        setArmed(true);
        const raf = window.requestAnimationFrame(() => commit(fitView()));
        const done = window.setTimeout(() => setOpening(false), 430);
        return () => {
          window.cancelAnimationFrame(raf);
          window.clearTimeout(done);
        };
      }
    }
    commit(next);
    setArmed(true);
  }, [loaded, ladies, fitView, commit, from, size]);

  useEffect(() => {
    if (!armed || !loaded || !stages || fullAsked.current || shown === stages.full) return;
    if (view.scale < fitScale * 1.5) return;
    requestFull();
  }, [armed, loaded, stages, shown, view.scale, fitScale, requestFull]);

  const settle = useCallback((ms: number) => {
    window.clearTimeout(quietTimer.current);
    setQuiet(false);
    if (sliderHot.current) return;
    if (!ladies || prefersReduced() || fullWaitRef.current) return;
    quietTimer.current = window.setTimeout(() => setQuiet(true), ms);
  }, [ladies]);

  useEffect(() => {
    if (!ladies) return;
    closeRef.current?.focus();
    settle(3000);
    return () => window.clearTimeout(quietTimer.current);
  }, [ladies, settle]);

  useEffect(() => {
    if (!ladies || !fullWait) return;
    window.clearTimeout(quietTimer.current);
    setQuiet(false);
    return () => {
      if (prefersReduced() || sliderHot.current) return;
      quietTimer.current = window.setTimeout(() => setQuiet(true), 2500);
    };
  }, [fullWait, ladies]);

  useEffect(() => {
    if (quiet) setPinchDone(true);
  }, [quiet]);

  const closePicks = useCallback(() => {
    setPicksOpen(false);
    window.setTimeout(() => pickTriggerRef.current?.focus(), 0);
  }, []);

  const picksFocused = useRef(false);
  useEffect(() => {
    if (!ladies || !picksOpen) {
      picksFocused.current = false;
      return;
    }
    if (picksFocused.current) return;
    picksFocused.current = true;
    const list = picks || [];
    const at = Math.max(0, list.findIndex((item) => item.id === activeId));
    pickPopRef.current?.querySelectorAll<HTMLButtonElement>('button')[at]?.focus();
  }, [ladies, picksOpen, picks, activeId]);

  useEffect(() => {
    if (!ladies || !picksOpen) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (pickPopRef.current?.contains(target) || pickTriggerRef.current?.contains(target)) return;
      closePicks();
    };
    const onKey = (e: KeyboardEvent) => {
      const pop = pickPopRef.current;
      if (!pop) return;
      const buttons = [...pop.querySelectorAll<HTMLButtonElement>('button')];
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closePicks();
        return;
      }
      if (e.key === 'Tab') {
        if (!buttons.length) return;
        e.preventDefault();
        e.stopPropagation();
        const dir = e.shiftKey ? -1 : 1;
        const next = i < 0 ? 0 : (i + dir + buttons.length) % buttons.length;
        buttons[next]?.focus();
        return;
      }
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') {
        if ((e.key === 'Enter' || e.key === ' ') && i >= 0) {
          e.preventDefault();
          e.stopPropagation();
          buttons[i].click();
        }
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const from = i < 0 ? 0 : i;
      const next = e.key === 'ArrowRight' ? from + 1
        : e.key === 'ArrowLeft' ? from - 1
          : e.key === 'ArrowDown' ? from + pickCols
            : from - pickCols;
      if (next >= 0 && next < buttons.length) buttons[next]?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [ladies, picksOpen, closePicks, pickCols]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const ro = new ResizeObserver(() => {
      const fitted = fitView();
      setFitScale(fitted.scale);
      if (Math.abs(viewRef.current.scale - fitted.scale) < 0.03) commit(fitted);
    });
    ro.observe(stage);
    const onWheelNative = (e: WheelEvent) => {
      e.preventDefault();
      if (ladies) noteUserZoom();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      zoomAt(e.clientX, e.clientY, viewRef.current.scale * factor);
    };
    stage.addEventListener('wheel', onWheelNative, { passive: false });
    return () => {
      ro.disconnect();
      stage.removeEventListener('wheel', onWheelNative);
    };
  }, [fitView, commit, zoomAt, ladies, noteUserZoom]);

  useEffect(() => {
    if (!ladies) return;
    let mql: MediaQueryList | null = null;
    const reclamp = () => {
      const dpr = window.devicePixelRatio || 1;
      const limit = Math.max(1 / dpr, fitScale);
      const cur = viewRef.current;
      if (!(cur.scale > limit) || cur.scale <= 0) return;
      const stage = stageRef.current;
      if (!stage) return;
      const s = limit;
      const k = s / cur.scale;
      const px = stage.clientWidth / 2;
      const py = stage.clientHeight / 2;
      commit({
        x: px - (px - cur.x) * k,
        y: py - (py - cur.y) * k,
        scale: s,
      });
    };
    const onRes = () => {
      watch();
      reclamp();
    };
    const watch = () => {
      mql?.removeEventListener('change', onRes);
      const dpr = window.devicePixelRatio || 1;
      mql = window.matchMedia(`(resolution: ${dpr}dppx)`);
      mql.addEventListener('change', onRes);
    };
    watch();
    window.addEventListener('resize', reclamp);
    return () => {
      mql?.removeEventListener('change', onRes);
      window.removeEventListener('resize', reclamp);
    };
  }, [ladies, fitScale, commit]);

  const onPointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    ptsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptsRef.current.size === 2) {
      const [a, b] = [...ptsRef.current.values()];
      pinchRef.current = {
        dist: dist(a, b),
        view: { ...viewRef.current },
      };
      dragRef.current = null;
      return;
    }
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      vx: viewRef.current.x,
      vy: viewRef.current.y,
    };
    swipeRef.current = {
      x: e.clientX,
      y: e.clientY,
      fit: viewRef.current.scale <= fitScale * 1.06,
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!ptsRef.current.has(e.pointerId)) return;
    ptsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptsRef.current.size >= 2 && pinchRef.current) {
      if (ladies) {
        wantFullStop.current = false;
        noteUserZoom();
      }
      const [a, b] = [...ptsRef.current.values()];
      const d = dist(a, b);
      const m = mid(a, b);
      const ratio = d / Math.max(pinchRef.current.dist, 1);
      const start = pinchRef.current.view;
      const s = clampScale(start.scale * ratio);
      const k = s / start.scale;
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const px = m.x - rect.left;
      const py = m.y - rect.top;
      commit({
        x: px - (px - start.x) * k,
        y: py - (py - start.y) * k,
        scale: s,
      });
      return;
    }
    const drag = dragRef.current;
    if (!drag) return;
    const swipe = swipeRef.current;
    if (swipe?.fit) {
      const dx = e.clientX - swipe.x;
      const dy = e.clientY - swipe.y;
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) return;
    }
    const nx = drag.vx + (e.clientX - drag.x);
    const ny = drag.vy + (e.clientY - drag.y);
    if (nx === viewRef.current.x && ny === viewRef.current.y) return;
    if (ladies) wantFullStop.current = false;
    commit({
      ...viewRef.current,
      x: nx,
      y: ny,
    });
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const swipe = swipeRef.current;
    const last = ptsRef.current.size <= 1;
    const wasPinch = Boolean(pinchRef.current);
    ptsRef.current.delete(e.pointerId);
    if (ptsRef.current.size < 2) pinchRef.current = null;
    if (ptsRef.current.size === 0) dragRef.current = null;
    if (last && swipe?.fit && !wasPinch) {
      const dx = e.clientX - swipe.x;
      const dy = e.clientY - swipe.y;
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        if (dx < 0) onNext?.();
        else onPrev?.();
      }
    }
    swipeRef.current = null;
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (ladies) noteUserZoom();
    const nearFit = Math.abs(viewRef.current.scale - fitScale) < 0.04;
    if (nearFit) {
      if (ladies) fullStopRef.current();
      else zoomAt(e.clientX, e.clientY, 1);
    } else {
      if (ladies) wantFullStop.current = false;
      commit(fitView());
    }
  };

  const atActual = Math.abs(view.scale - 1) < 0.03;
  const loadedW = nat.w || 1;
  const fullW = fullWRef.current || 5120;
  const dpr = readDpr();
  const zoomNorm = (view.scale * loadedW) / fullW;
  const zoomMin = Math.max(1e-4, (fitScale * loadedW) / fullW);
  const fullLanded = Boolean(stages && shown === stages.full);
  const zoomCap = Math.max(zoomMin, (fullLanded ? 1 : loadedW / fullW) / dpr);
  const zoomNow = Math.min(zoomCap, Math.max(zoomMin, zoomNorm));
  const zoomSpan = Math.log(Math.max(1 / dpr, zoomMin * 1.0001)) - Math.log(zoomMin);
  const zoomT = zoomSpan > 0 ? (Math.log(zoomNow) - Math.log(zoomMin)) / zoomSpan : 0;
  const sliderValue = Math.round(Math.min(1, Math.max(0, zoomT)) * 1000);
  const atFullPixels = zoomNorm * dpr >= 0.98;
  const zoomPct = (z: number) => Math.round(100 * z * dpr);
  const applyZoomNorm = (value: number) => {
    wantFullStop.current = false;
    noteUserZoom();
    const next = Math.min(zoomCap, Math.max(zoomMin, value));
    const stage = stageRef.current;
    if (!stage || !loadedW) return;
    const rect = stage.getBoundingClientRect();
    zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, (next * fullW) / loadedW);
  };
  const nudgeZoom = (steps: number) => {
    const t = Math.min(1, Math.max(0, zoomT + steps / 12));
    const next = Math.exp(Math.log(zoomMin) + t * zoomSpan);
    applyZoomNorm(next);
  };
  const goFullStop = () => {
    noteUserZoom();
    requestFull();
    const stage = stageRef.current;
    const fullUrl = stages?.full;
    const { nw, nh } = size();
    if (fullUrl && shown === fullUrl && stage && nw && nh) {
      wantFullStop.current = false;
      commit(centreMaster(nw, nh, trueStop(nw, nh)));
      return;
    }
    wantFullStop.current = true;
    if (stage && nw && nh) commit(centreMaster(nw, nh, trueStop(nw, nh)));
  };
  fullStopRef.current = goFullStop;
  requestFullRef.current = requestFull;
  const onSliderKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!ZOOM_SLIDER_KEYS.has(e.key)) return;
    e.preventDefault();
    if (e.key === 'Home') {
      wantFullStop.current = false;
      commit(fitView());
      return;
    }
    if (e.key === 'End') {
      noteUserZoom();
      goFullStop();
      return;
    }
    noteUserZoom();
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === '+' || e.key === '='
      ? 1
      : e.key === 'PageUp'
        ? 4
        : e.key === 'PageDown'
          ? -4
          : -1;
    nudgeZoom(dir);
  };
  const armSlider = () => {
    sliderHot.current = true;
    window.clearTimeout(quietTimer.current);
    setQuiet(false);
    noteUserZoom();
    requestFull();
  };
  const releaseSlider = () => {
    sliderHot.current = sliderFocus.current || sliderDrag.current;
    if (!sliderHot.current) settle(2500);
  };
  const zoomedOut = view.scale <= fitScale * 1.06;
  const frameOn = !(fitScale > 0 && view.scale > fitScale * 1.02);
  const pct = ladies ? zoomPct(zoomNorm) : Math.round(view.scale * 100);
  const fineDesktop = typeof window !== 'undefined'
    && window.matchMedia('(min-width: 721px) and (min-height: 521px)').matches
    && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const showPinch = ladies && pinchOn && !pinchDone && !fineDesktop;
  const hintText = fullWait
    ? 'Loading full resolution…'
    : showPinch
      ? 'Pinch to look closer..'
      : `${pct}% · ${hint || 'drag to move · pinch or scroll to zoom · 100% is true size'}`;
  const lookClass = [
    'ex-look',
    setOn && triptych ? 'is-set' : '',
    ladies ? 'is-ladies' : '',
    ladies && opening ? 'is-opening' : '',
    ladies && quiet ? 'is-quiet' : '',
  ].filter(Boolean).join(' ');

  return (
    <div
      className={lookClass}
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      onPointerDown={() => {
        if (ladies) settle(2500);
      }}
    >
      <div className="ex-look-bar">
        <p className="ex-look-title">{setOn && triptych ? 'Will It.. · All three' : title || alt}</p>
        <div className="ex-look-tools">
          {triptych ? (
            <button
              type="button"
              className={`ex-set-toggle${setOn ? ' is-on' : ''}`}
              aria-pressed={setOn}
              aria-label={setOn ? 'Single' : 'All three'}
              onClick={() => setSetOn((v) => !v)}
            >
              <SquaresIcon />
              <span className="ex-set-toggle-label">{setOn ? 'Single' : 'All three'}</span>
            </button>
          ) : null}
          {!ladies || viewsOpen ? (
            <>
              <button
                type="button"
                className="ex-look-zoom"
                onClick={() => {
                  if (ladies) wantFullStop.current = false;
                  commit(fitView());
                }}
              >
                Fit
              </button>
              {ladies ? (
                <input
                  ref={sliderRef}
                  type="range"
                  className="ex-look-zoom-range"
                  data-zoom="ladies"
                  min={0}
                  max={1000}
                  step={1}
                  value={sliderValue}
                  aria-label="Zoom"
                  aria-valuemin={zoomPct(zoomMin)}
                  aria-valuemax={100}
                  aria-valuenow={zoomPct(zoomNow)}
                  aria-valuetext={`${zoomPct(zoomNow)}%`}
                  onChange={(e) => applyZoomNorm(Math.exp(Math.log(zoomMin) + (Number(e.target.value) / 1000) * zoomSpan))}
                  onKeyDown={onSliderKey}
                  onFocus={() => {
                    sliderFocus.current = true;
                    armSlider();
                  }}
                  onBlur={() => {
                    sliderFocus.current = false;
                    releaseSlider();
                  }}
                  onPointerDown={() => {
                    sliderDrag.current = true;
                    armSlider();
                    const up = () => {
                      sliderDrag.current = false;
                      window.removeEventListener('pointerup', up);
                      window.removeEventListener('pointercancel', up);
                      releaseSlider();
                    };
                    window.addEventListener('pointerup', up);
                    window.addEventListener('pointercancel', up);
                  }}
                />
              ) : null}
              <button
                type="button"
                className={`ex-look-zoom${(ladies ? atFullPixels : atActual) ? ' is-on' : ''}`}
                onClick={() => {
                  if (ladies) goFullStop();
                  else commit(actualView());
                }}
              >
                100%
              </button>
              {stages && shown !== stages.full ? (
                <button
                  type="button"
                  onClick={() => {
                    if (ladies) noteUserZoom();
                    requestFull();
                  }}
                >
                  Full
                </button>
              ) : null}
            </>
          ) : null}
          {ladies ? (
            <button
              type="button"
              className="ex-look-icon"
              aria-expanded={viewsOpen}
              aria-label={viewsOpen ? 'Close view options' : 'View options'}
              onClick={() => setViewsOpen((open) => !open)}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path
                  d={viewsOpen ? 'M6 14.5 12 8.5l6 6' : 'M6 9.5 12 15.5l6-6'}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          ) : null}
          {ladies && picks && picks.length ? (
            <>
              <button
                ref={pickTriggerRef}
                type="button"
                className="ex-look-icon"
                aria-label="Choose a work"
                aria-expanded={picksOpen}
                aria-haspopup="true"
                onClick={() => setPicksOpen((open) => !open)}
              >
                <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
                  <path d="M4 4h6.2v6.2H4zM13.8 4H20v6.2h-6.2zM4 13.8h6.2V20H4zM13.8 13.8H20V20h-6.2z" fill="none" stroke="currentColor" strokeWidth="1.4" />
                </svg>
              </button>
              {picksOpen ? (
                <div
                  ref={pickPopRef}
                  className={`ex-look-picks${pickCols === 4 ? ' is-grand' : ''}`}
                  role="group"
                  aria-label="Choose a work"
                >
                  {pickCols === 4 ? (
                    <>
                      <span className="ex-look-pick-gap" aria-hidden="true" />
                      {GRAND_HEADS.map((name) => (
                        <span key={name} className="ex-look-pick-head" aria-hidden="true">{name}</span>
                      ))}
                      {GRAND_ROWS.map((palette, row) => (
                        <Fragment key={palette}>
                          <span className="ex-look-pick-row" aria-hidden="true">{palette}</span>
                          {picks.slice(row * 4, row * 4 + 4).map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              className="ex-look-pick-thumb"
                              data-current={item.id === activeId ? 'true' : 'false'}
                              aria-label={item.spoken}
                              aria-current={item.id === activeId ? 'true' : undefined}
                              onClick={() => {
                                if (item.id !== activeId) onPick?.(item.id);
                                closePicks();
                              }}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img alt="" src={item.src} decoding="async" draggable={false} />
                            </button>
                          ))}
                        </Fragment>
                      ))}
                    </>
                  ) : picks.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="ex-look-pick-thumb"
                      data-current={item.id === activeId ? 'true' : 'false'}
                      aria-label={item.spoken}
                      aria-current={item.id === activeId ? 'true' : undefined}
                      onClick={() => {
                        if (item.id !== activeId) onPick?.(item.id);
                        closePicks();
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img alt="" src={item.src} decoding="async" draggable={false} />
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </>
          ) : null}
          <button ref={closeRef} type="button" className="ex-look-close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
      </div>
      <div
        ref={stageRef}
        className="ex-look-stage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={onDoubleClick}
      >
        {!loaded ? <div className="ex-look-loading">Loading canvas…</div> : null}
        {video ? (
          // eslint-disable-next-line jsx-a11y/media-has-caption
          <video
            ref={videoRef}
            key={src}
            src={src}
            poster={poster}
            muted
            loop
            autoPlay
            playsInline
            draggable={false}
            onLoadedMetadata={() => {
              const v = videoRef.current;
              if (v?.videoWidth) setNat({ w: v.videoWidth, h: v.videoHeight });
              setLoaded(true);
              v?.play().catch(() => {});
            }}
            style={{
              width: nat.w,
              height: nat.h,
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
              opacity: loaded ? 1 : 0,
            }}
          />
        ) : ladies ? (
          <div
            className="ex-look-piece"
            style={{
              width: nat.w,
              height: nat.h,
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
              opacity: loaded ? 1 : 0,
            }}
          >
            <div className={`ex-theatre-canvas ex-arrange-frame${frameOn ? '' : ' is-off'}`} aria-hidden="true">
              <div className="ex-arrange-mat" />
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              src={stepped ? shown : src}
              alt={alt}
              draggable={false}
              decoding="async"
              onLoad={() => {
                const img = imgRef.current;
                if (img?.naturalWidth && (!stepped || !loaded)) {
                  setNat({ w: img.naturalWidth, h: img.naturalHeight });
                }
                setLoaded(true);
              }}
              style={{ width: '100%', height: '100%' }}
            />
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            ref={imgRef}
            src={stepped ? shown : src}
            alt={alt}
            draggable={false}
            decoding="async"
            onLoad={() => {
              const img = imgRef.current;
              if (img?.naturalWidth && (!stepped || !loaded)) {
                setNat({ w: img.naturalWidth, h: img.naturalHeight });
              }
              setLoaded(true);
            }}
            style={{
              width: nat.w,
              height: nat.h,
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
              opacity: loaded ? 1 : 0,
            }}
          />
        )}
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={cover.url}
            alt=""
            aria-hidden="true"
            draggable={false}
            decoding="async"
            onLoad={(e) => {
              setCoverOn(true);
              const el = e.currentTarget;
              const done = (ev?: TransitionEvent) => {
                if (ev && ev.propertyName !== 'opacity') return;
                finishCover();
              };
              if (wantFullStop.current && prefersReduced()) {
                finishCover();
                return;
              }
              el.addEventListener('transitionend', done, { once: true });
              window.setTimeout(() => finishCover(), 260);
            }}
            style={{
              width: cover.w,
              height: cover.h,
              zIndex: 1,
              transform: `translate(${view.x}px, ${view.y}px) scale(${cover.scale})`,
              opacity: coverOn ? 1 : 0,
              transition: 'opacity 220ms ease',
            }}
          />
        ) : null}
        {!ladies && zoomedOut && onPrev ? (
          <button
            type="button"
            className="ex-look-arrow is-prev"
            aria-label="Previous work"
            onPointerDown={(ev) => ev.stopPropagation()}
            onClick={onPrev}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d="M14.5 5.5 8 12l6.5 6.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        ) : null}
        {!ladies && zoomedOut && onNext ? (
          <button
            type="button"
            className="ex-look-arrow is-next"
            aria-label="Next work"
            onPointerDown={(ev) => ev.stopPropagation()}
            onClick={onNext}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d="M9.5 5.5 16 12l-6.5 6.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        ) : null}
      </div>
      {setOn && triptych ? (
        <TriptychSet
          look
          cells={triptych.sources.map((src, i) => ({
            src,
            label: triptych.labels[i] || `Panel 0${i + 1}`,
          }))}
          onPick={(i) => {
            setSetOn(false);
            triptych.onPick(i);
          }}
        />
      ) : null}
      {nav ? <div className="ex-look-nav">{nav}</div> : null}
      {ladies ? (
        <div className="ex-look-dock">
          <button
            type="button"
            className={`ex-look-arrow is-prev${zoomedOut && onPrev ? '' : ' is-slot'}`}
            aria-label="Previous work"
            aria-hidden={zoomedOut && onPrev ? undefined : true}
            tabIndex={zoomedOut && onPrev ? 0 : -1}
            onPointerDown={(ev) => ev.stopPropagation()}
            onClick={zoomedOut && onPrev ? onPrev : undefined}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d="M14.5 5.5 8 12l6.5 6.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <p className="ex-look-hint">{hintText}</p>
          <button
            type="button"
            className={`ex-look-arrow is-next${zoomedOut && onNext ? '' : ' is-slot'}`}
            aria-label="Next work"
            aria-hidden={zoomedOut && onNext ? undefined : true}
            tabIndex={zoomedOut && onNext ? 0 : -1}
            onPointerDown={(ev) => ev.stopPropagation()}
            onClick={zoomedOut && onNext ? onNext : undefined}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d="M9.5 5.5 16 12l-6.5 6.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      ) : (
        <p className="ex-look-hint">{hintText}</p>
      )}
    </div>
  );
}
