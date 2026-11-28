import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { ExploreWork } from '../config/catalog';
import { workAlt } from '../lib/content';

const HOLD = 3500;
const POSTER = '/afterglow/reveal-poster.jpg';
const END = '/afterglow/reveal-end.jpg';
const FORWARD = '/afterglow/reveal.mp4';
const REVERSE = '/afterglow/reveal-reverse.mp4';

type WorkKey = 'burnout' | 'afterglow';

type LoopApi = {
  toggle: (key: WorkKey) => void;
};

function labelFor(key: WorkKey) {
  return key === 'burnout' ? 'Burnout' : 'Afterglow';
}

export function SideNotesNiche({
  burnout,
  afterglow,
  onOpen,
}: {
  burnout: ExploreWork;
  afterglow: ExploreWork;
  onOpen: (work: ExploreWork) => void;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const stillRef = useRef<HTMLImageElement>(null);
  const fwdRef = useRef<HTMLVideoElement>(null);
  const revRef = useRef<HTMLVideoElement>(null);
  const api = useRef<LoopApi>({ toggle: () => {} });

  const [motionReady, setMotionReady] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [videosOn, setVideosOn] = useState(true);
  const [current, setCurrent] = useState<WorkKey>('burnout');
  const [pressed, setPressed] = useState<WorkKey | null>(null);
  const [stillSrc, setStillSrc] = useState(POSTER);
  const [onVideo, setOnVideo] = useState<'fwd' | 'rev' | null>(null);
  const [fading, setFading] = useState(false);
  const [revHot, setRevHot] = useState(false);

  const showVideos = motionReady && !reduced && videosOn;
  const label = labelFor(current);
  const shown = current === 'afterglow' ? afterglow : burnout;

  useEffect(() => {
    const poster = new Image();
    poster.src = POSTER;
    const end = new Image();
    end.src = END;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => {
      const on = mq.matches;
      setReduced(on);
      if (on) {
        setCurrent('burnout');
        setPressed('burnout');
        setStillSrc(POSTER);
        setOnVideo(null);
        setFading(false);
      }
    };
    apply();
    setMotionReady(true);
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  useEffect(() => {
    if (!showVideos) return;
    const frame = frameRef.current;
    const fwd = fwdRef.current;
    const rev = revRef.current;
    if (!frame || !fwd || !rev) return;

    let alive = true;
    let failed = false;
    let reverseOk = true;
    let mode: 'loop' | 'still' = 'loop';
    let work: WorkKey = 'burnout';
    let phase: 'hold' | 'play' | 'fade' | 'wait' = 'hold';
    let holdLeft = HOLD;
    let holdStarted = 0;
    let holdTimer = 0;
    let clock = false;
    let started = false;
    let visible = false;
    let pageOn = !document.hidden;
    let waitGen = 0;

    const canRun = () => alive && !failed && mode === 'loop' && visible && pageOn;

    const clearHold = () => {
      if (!holdTimer) return;
      window.clearTimeout(holdTimer);
      holdTimer = 0;
    };

    const cancelWait = () => {
      waitGen += 1;
    };

    const setStillDom = (src: string) => {
      const img = stillRef.current;
      if (img && img.getAttribute('src') !== src) img.src = src;
      setStillSrc(src);
    };

    const setUi = (next: WorkKey, loop: boolean) => {
      work = next;
      setCurrent(next);
      setPressed(loop ? null : next);
    };

    const showVideo = (which: 'fwd' | 'rev') => {
      fwd.classList.toggle('is-on', which === 'fwd');
      rev.classList.toggle('is-on', which === 'rev');
      fwd.classList.remove('is-fade');
      rev.classList.remove('is-fade');
      setOnVideo(which);
      setFading(false);
      if (which === 'rev') setStillDom(POSTER);
    };

    const hideVideos = () => {
      fwd.pause();
      rev.pause();
      fwd.classList.remove('is-on', 'is-fade');
      rev.classList.remove('is-on', 'is-fade');
      setOnVideo(null);
      setFading(false);
    };

    const prime = (video: HTMLVideoElement) => {
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
    };

    const seekTo = (video: HTMLVideoElement, time: number) => {
      const apply = () => {
        if (!alive) return;
        try {
          if (Math.abs(video.currentTime - time) > 0.05) video.currentTime = time;
        } catch {
          /* metadata not ready */
        }
      };
      if (video.readyState >= 1) apply();
      else video.addEventListener('loadedmetadata', apply, { once: true });
    };

    const waitForFrame = (video: HTMLVideoElement) => {
      const gen = ++waitGen;
      if (video.readyState >= 2 && !video.seeking) return Promise.resolve(true);
      return new Promise<boolean>((resolve) => {
        let settled = false;
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          video.removeEventListener('seeked', check);
          video.removeEventListener('loadeddata', check);
          window.clearTimeout(timer);
          resolve(ok && gen === waitGen);
        };
        const check = () => {
          if (gen !== waitGen) {
            finish(false);
            return;
          }
          if (video.readyState >= 2 && !video.seeking) finish(true);
        };
        video.addEventListener('seeked', check);
        video.addEventListener('loadeddata', check);
        const timer = window.setTimeout(() => finish(true), 1500);
        check();
      });
    };

    const armHold = () => {
      clearHold();
      if (!canRun() || !clock) return;
      const token = phase;
      holdStarted = performance.now();
      const delay = holdLeft;
      holdTimer = window.setTimeout(() => {
        holdTimer = 0;
        if (!alive || mode !== 'loop') return;
        if (token === 'fade') finishFade();
        else void beginPlay();
      }, delay);
    };

    const freezeHold = () => {
      if (!holdTimer) return;
      holdLeft = Math.max(0, holdLeft - (performance.now() - holdStarted));
      clearHold();
    };

    const failStills = () => {
      if (failed) return;
      failed = true;
      mode = 'still';
      clock = false;
      clearHold();
      cancelWait();
      hideVideos();
      setVideosOn(false);
      setCurrent('burnout');
      setPressed('burnout');
      setStillDom(POSTER);
    };

    const finishFade = () => {
      fwd.pause();
      seekTo(fwd, 0);
      clock = false;
      phase = 'wait';
      void waitForFrame(fwd).then((ok) => {
        if (!ok || !alive || mode !== 'loop' || failed) return;
        fwd.classList.remove('is-fade');
        showVideo('fwd');
        setUi('burnout', true);
        phase = 'hold';
        holdLeft = HOLD;
        clock = true;
        armHold();
      });
    };

    const fadeToBurnout = () => {
      phase = 'fade';
      clock = true;
      holdLeft = 1200;
      setStillDom(POSTER);
      const shown = rev.classList.contains('is-on') ? rev : fwd;
      shown.classList.add('is-fade');
      setFading(true);
      armHold();
    };

    const presentHold = (next: WorkKey) => {
      showVideo(next === 'burnout' ? 'fwd' : 'rev');
      setUi(next, true);
      phase = 'hold';
      holdLeft = HOLD;
      clock = true;
      armHold();
    };

    const swapTo = (which: 'fwd' | 'rev') => {
      const video = which === 'fwd' ? fwd : rev;
      const next: WorkKey = which === 'fwd' ? 'burnout' : 'afterglow';
      if (video.readyState >= 2 && !video.seeking) {
        presentHold(next);
        return;
      }
      phase = 'wait';
      clock = false;
      void waitForFrame(video).then((ok) => {
        if (!ok || !alive || mode !== 'loop' || failed) return;
        presentHold(next);
      });
    };

    const playFailed = (video: HTMLVideoElement, err: unknown) => {
      if (!alive || failed || !canRun() || mode !== 'loop') return;
      const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: string }).name) : '';
      if (name === 'AbortError') return;
      if (video === fwd) failStills();
      else {
        reverseOk = false;
        fadeToBurnout();
      }
    };

    const beginPlay = async () => {
      if (!alive || mode !== 'loop' || failed) return;
      if (work === 'afterglow' && !reverseOk) {
        fadeToBurnout();
        return;
      }
      phase = 'play';
      clock = false;
      const video = work === 'burnout' ? fwd : rev;
      prime(video);
      if (work === 'burnout') {
        rev.preload = 'auto';
        setRevHot(true);
        seekTo(rev, 0);
      } else {
        seekTo(fwd, 0);
      }
      if (!canRun()) return;
      try {
        await video.play();
        if (!alive || !canRun() || mode !== 'loop' || phase !== 'play') video.pause();
      } catch (err) {
        playFailed(video, err);
      }
    };

    const enterHold = (next: WorkKey) => {
      clearHold();
      cancelWait();
      clock = false;
      mode = 'loop';
      work = next;
      phase = 'hold';
      holdLeft = HOLD;
      fwd.pause();
      rev.pause();
      setUi(next, true);
      if (next === 'afterglow' && !reverseOk) {
        showVideo('fwd');
        clock = true;
        armHold();
        return;
      }
      const video = next === 'burnout' ? fwd : rev;
      seekTo(video, 0);
      if (video.readyState >= 2 && !video.seeking) {
        presentHold(next);
        return;
      }
      phase = 'wait';
      void waitForFrame(video).then((ok) => {
        if (!ok || !alive || mode !== 'loop' || work !== next || failed) return;
        presentHold(next);
      });
    };

    const pauseActivity = () => {
      if (phase === 'hold' || phase === 'fade') freezeHold();
      if (phase === 'play') {
        fwd.pause();
        rev.pause();
      }
    };

    const resumeActivity = () => {
      if (!canRun()) return;
      if (!started) {
        started = true;
        enterHold('burnout');
        return;
      }
      if (phase === 'play') {
        if (work === 'afterglow' && !reverseOk) {
          fadeToBurnout();
          return;
        }
        const video = work === 'afterglow' ? rev : fwd;
        prime(video);
        void video.play().then(() => {
          if (!canRun()) video.pause();
        }).catch((err: unknown) => {
          playFailed(video, err);
        });
        return;
      }
      if (clock) armHold();
    };

    const onForwardEnded = () => {
      if (!alive || mode !== 'loop' || work !== 'burnout') return;
      fwd.pause();
      if (!reverseOk) {
        setUi('afterglow', true);
        phase = 'hold';
        holdLeft = HOLD;
        clock = true;
        showVideo('fwd');
        armHold();
        return;
      }
      swapTo('rev');
    };

    const onReverseEnded = () => {
      if (!alive || mode !== 'loop' || work !== 'afterglow') return;
      rev.pause();
      swapTo('fwd');
    };

    const onReverseError = () => {
      reverseOk = false;
      if (!alive || mode !== 'loop') return;
      if (phase === 'play' && work === 'afterglow') {
        rev.pause();
        fadeToBurnout();
      }
    };

    prime(fwd);
    prime(rev);
    fwd.addEventListener('ended', onForwardEnded);
    fwd.addEventListener('error', failStills);
    rev.addEventListener('ended', onReverseEnded);
    rev.addEventListener('error', onReverseError);

    const onPage = () => {
      pageOn = !document.hidden;
      if (canRun()) resumeActivity();
      else pauseActivity();
    };
    document.addEventListener('visibilitychange', onPage);

    const io = new IntersectionObserver(
      ([entry]) => {
        visible = !!entry && entry.intersectionRatio >= 0.25;
        if (canRun()) resumeActivity();
        else pauseActivity();
      },
      { threshold: [0, 0.25, 0.5, 1] },
    );
    io.observe(frame);

    api.current.toggle = (key) => {
      if (failed) return;
      if (mode === 'still' && work === key) {
        started = true;
        enterHold(key);
        if (!canRun()) pauseActivity();
        return;
      }
      mode = 'still';
      clock = false;
      phase = 'hold';
      holdLeft = HOLD;
      clearHold();
      cancelWait();
      const src = key === 'burnout' ? POSTER : END;
      setStillDom(src);
      hideVideos();
      setUi(key, false);
    };

    return () => {
      alive = false;
      cancelWait();
      clearHold();
      io.disconnect();
      document.removeEventListener('visibilitychange', onPage);
      fwd.removeEventListener('ended', onForwardEnded);
      fwd.removeEventListener('error', failStills);
      rev.removeEventListener('ended', onReverseEnded);
      rev.removeEventListener('error', onReverseError);
      fwd.pause();
      rev.pause();
      api.current.toggle = () => {};
    };
  }, [showVideos]);

  const open = () => onOpen(shown);

  const onToggle = (key: WorkKey) => {
    if (!showVideos) {
      setCurrent(key);
      setPressed(key);
      setStillSrc(key === 'burnout' ? POSTER : END);
      return;
    }
    api.current.toggle(key);
  };

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    open();
  };

  const videoClass = (which: 'fwd' | 'rev') => {
    if (onVideo !== which) return undefined;
    return fading ? 'is-on is-fade' : 'is-on';
  };

  return (
    <section className="sn-wall" aria-label="Side Notes">
      <i className="sn-lamp" aria-hidden="true" />
      <div className="sn-inner">
        <div
          ref={frameRef}
          className="sn-frame ex-arrange-frame"
          role="button"
          tabIndex={0}
          aria-label={`Open ${label} in Theatre`}
          onClick={open}
          onKeyDown={onKey}
        >
          <span className="ex-arrange-mat">
            <img
              ref={stillRef}
              className="sn-still"
              src={stillSrc}
              width={1600}
              height={900}
              alt={workAlt(shown, `${label}, from Side Notes, by Nikxname`)}
            />
            {showVideos ? (
              <>
                <video
                  ref={fwdRef}
                  src={FORWARD}
                  poster={POSTER}
                  muted
                  playsInline
                  preload="metadata"
                  aria-hidden="true"
                  className={videoClass('fwd')}
                />
                <video
                  ref={revRef}
                  src={REVERSE}
                  poster={END}
                  muted
                  playsInline
                  preload={revHot ? 'auto' : 'metadata'}
                  aria-hidden="true"
                  className={videoClass('rev')}
                />
              </>
            ) : null}
          </span>
        </div>
        <div className="sn-plaque">
          <p className="exh-plaque-k">Side Notes</p>
          <p className="sn-title">{label}</p>
          <button type="button" className="exh-plaque-go" onClick={open}>
            Open in Theatre ›
          </button>
        </div>
        <div className="sn-toggle" role="group" aria-label="Choose a work to hold">
          <button
            type="button"
            aria-pressed={pressed === 'burnout'}
            className={pressed == null && current === 'burnout' ? 'is-current' : undefined}
            onClick={() => onToggle('burnout')}
          >
            <span>Burnout</span>
          </button>
          <button
            type="button"
            aria-pressed={pressed === 'afterglow'}
            className={pressed == null && current === 'afterglow' ? 'is-current' : undefined}
            onClick={() => onToggle('afterglow')}
          >
            <span>Afterglow</span>
          </button>
        </div>
      </div>
    </section>
  );
}
