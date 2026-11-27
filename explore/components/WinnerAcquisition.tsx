import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { ExploreWork } from '../config/catalog';
import { BLOCK_PANELS, BLOCK_WORK_TITLE, blockPanelRevealed } from '../config/on-the-block';
import { getVoicesWorks, voicesPanelLabel } from '../lib/voicesWorks';
import { catalogueThumbUrl, isVideoWork } from '../lib/mediaUrl';

type Props = {
  onAtelier: () => void;
  onSelect: (work: ExploreWork) => void;
};

const ORDER = ['one-of-ones-7', 'one-of-ones-6', 'one-of-ones-5'];
const GREET_KEY = 'nikx-voices-acquisition';

function greetingSeen(): boolean {
  try {
    return window.localStorage.getItem(GREET_KEY) === '1';
  } catch {
    return false;
  }
}

function rememberGreeting() {
  try {
    window.localStorage.setItem(GREET_KEY, '1');
  } catch {
    /* a private window may refuse the note; the sentence can return once */
  }
}

function stillFor(work: ExploreWork) {
  return work.originCoverUrl || work.coverUrl || '';
}

/**
 * Voices Of Time, shown only in the winning wallet's own garden.
 * Three panels, then a direct hang in Atelier.
 */
export function WinnerAcquisition({ onAtelier, onSelect }: Props) {
  const works = getVoicesWorks();
  const ordered = ORDER.map((id) => works.find((w) => w.id === id)).filter(
    (w): w is ExploreWork => Boolean(w),
  );
  const [quiet, setQuiet] = useState(false);
  const [greet, setGreet] = useState(false);

  useEffect(() => {
    setGreet(!greetingSeen());
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setQuiet(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  if (!ordered.length) return null;

  return (
    <motion.section
      className="ex-voices-hang ex-garden-acquisition"
      aria-label="Your acquisition, Voices Of Time"
      initial={quiet ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 1.5, ease: [0.22, 1, 0.36, 1] }}
    >
      <AnimatePresence>
        {greet ? (
          <motion.p
            className="ex-garden-acquisition-line"
            initial={quiet ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.8, ease: [0.22, 1, 0.36, 1] }}
            onAnimationComplete={rememberGreeting}
          >
            Congratulations on your new acquisition.
          </motion.p>
        ) : null}
      </AnimatePresence>
      <h2 className="ex-garden-acquisition-title">{BLOCK_WORK_TITLE}</h2>
      <button type="button" className="ex-read-more" onClick={onAtelier}>
        View in Atelier
      </button>
      <div className="ex-voices-row">
        {ordered.map((work, i) => {
          const panel = BLOCK_PANELS[i];
          const open = panel ? blockPanelRevealed(panel) : true;
          const still = catalogueThumbUrl(stillFor(work), 1800) || stillFor(work);
          const video = !quiet && open && isVideoWork(work) ? work.mediaUrl : undefined;
          const name = open ? voicesPanelLabel(i) : 'Unrevealed';
          return (
            <button
              key={work.id}
              type="button"
              className="ex-voices-cell"
              onClick={() => onSelect(work)}
              aria-label={`Observe Voices Of Time, ${name}`}
            >
              {video ? (
                // eslint-disable-next-line jsx-a11y/media-has-caption
                <video src={video} poster={still} autoPlay muted loop playsInline />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={still} alt="" decoding="async" />
              )}
              <span>{name}</span>
            </button>
          );
        })}
      </div>
    </motion.section>
  );
}
