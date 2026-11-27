import { useState } from 'react';

type Work = {
  title: string;
  slug: string;
  minted: string;
  image: string;
  href: string;
};

const NOTES: Record<string, string> = {
  'reflection of self': 'The first 1/1 mint. A digital painting, made by hand.',
  'the last dance': 'A 1/1 painting. A silent conversation between the past and the present.',
  'life impressions': 'The first set minted was eight unique artworks.',
  'for her..': "A set of roses to celebrate Mother's Day.",
  'burn the roses': 'The first 1/1 minted digital animation.',
  'for you..': 'A twelve-part love story in painted roses.',
  'crimson falls': 'A 1/1 animation. The leap is ours alone.',
  'the void': 'A 44 piece meditation.',
  'puzzling eye': 'An edition of 9. This kicked off A Familiar Burn.',
  'fragment 1': 'The first fragment released.',
  'fragment 27': 'The last fragment released.',
  'blossom fragments': 'The final claim and unveiling of the masterpiece.',
  'flutter into the embers': 'Gifted to those who completed the entire puzzle.',
  'voices of time': 'A new 1/1 triptych, minted and auctioned.',
};

const AFB_CHAPTERS: Work[] = [
  {
    title: 'Puzzling Eye',
    slug: 'puzzling-eye',
    minted: '2026-05-25T14:10:35.000Z',
    image: 'https://assets.nikxart.xyz/explore/media/a-familiar-burn/puzzling-eye.gif',
    href: '/a-familiar-burn',
  },
  {
    title: 'Fragment 1',
    slug: 'fragment-1',
    minted: '2026-06-08T15:00:00.000Z',
    image: 'https://assets.nikxart.xyz/stageii/releasedfragment01.jpg',
    href: '/a-familiar-burn/fragment-01',
  },
  {
    title: 'Fragment 27',
    slug: 'fragment-27',
    minted: '2026-08-10T15:00:00.000Z',
    image: 'https://assets.nikxart.xyz/Fragment-27_Cover.jpg?v=cover-02',
    href: '/a-familiar-burn/fragment-27',
  },
  {
    title: 'Blossom Fragments',
    slug: 'blossom-fragments',
    minted: '2026-08-13T20:00:00.000Z',
    image:
      'https://assets.nikxart.xyz/cdn-cgi/image/width=240,quality=75,format=auto/BlossomFragments-Cover.gif',
    href: '/a-familiar-burn/blossom-fragments-still',
  },
  {
    title: 'Flutter Into The Embers',
    slug: 'flutter-into-the-embers',
    minted: '2026-09-18T02:11:23.000Z',
    image: '/timeline/embers-frame.jpg',
    href: '/flutter-into-the-embers',
  },
];

/** Square stills that fill the circle. Raster covers stay where they already do. */
const CIRCLE: Record<string, string> = {
  'the void': '/timeline/into-the-void.jpg',
  'voices of time': '/voices-of-time/pendant-still.webp?v=pendant',
};

function when(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function fold(list: Work[]): Work[] {
  const out: Work[] = [];
  let voices: Work | null = null;
  for (const work of list) {
    if (work.title.toLowerCase() === 'a familiar burn') continue;
    if (work.title.toLowerCase().startsWith('voices of time')) {
      const center = /panel\s*0*2/i.test(work.title);
      if (!voices || center) voices = { ...work, title: 'Voices Of Time' };
      continue;
    }
    out.push(work);
  }
  out.push(...AFB_CHAPTERS);
  if (voices) out.push(voices);
  out.sort((a, b) => a.minted.localeCompare(b.minted) || a.title.localeCompare(b.title));
  return out;
}

function circleFor(work: Work): string {
  return CIRCLE[work.title.toLowerCase()] || work.image;
}

export function WhoTimeline() {
  const [open, setOpen] = useState(false);
  const [works, setWorks] = useState<Work[] | null>(null);
  const [quiet, setQuiet] = useState(false);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (!next || works) return;
    void fetch('/api/who-timeline')
      .then((r) => r.json())
      .then((data: { works?: Work[] }) => {
        const list = fold(data.works || []);
        setWorks(list);
        setQuiet(list.length === 0);
      })
      .catch(() => setQuiet(true));
  };

  return (
    <section className={`ex-timeline${open ? ' is-open' : ''}`} aria-label="Works in the order they were minted">
      <button type="button" className="ex-timeline-tab" aria-expanded={open} onClick={toggle}>
        <span>Timeline</span>
        <i aria-hidden>{open ? '▾' : '▸'}</i>
      </button>
      {open ? (
        <>
          {works === null && !quiet ? <p className="ex-timeline-note">Gathering the mint dates.</p> : null}
          {quiet ? <p className="ex-timeline-note">The mint dates are quiet just now.</p> : null}
          {works && works.length > 0 ? (
            <ol className="ex-spine">
              {works.map((work, i) => {
                const note = NOTES[work.title.toLowerCase()] || '';
                const image = circleFor(work);
                const side = i % 2 === 0 ? 'is-right' : 'is-left';
                return (
                  <li key={work.slug} className={`ex-spine-node ${side}`}>
                    <a className="ex-spine-copy" href={work.href} target="_blank" rel="noopener noreferrer">
                      <time dateTime={work.minted}>{when(work.minted)}</time>
                      <strong>{work.title}</strong>
                      {note ? <p>{note}</p> : null}
                    </a>
                    <a
                      className="ex-spine-mark"
                      href={work.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-hidden="true"
                      tabIndex={-1}
                    >
                      {image ? <img src={image} alt="" /> : <span className="ex-spine-blank" />}
                    </a>
                  </li>
                );
              })}
            </ol>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
