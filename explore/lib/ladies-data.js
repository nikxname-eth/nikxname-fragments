/**
 * Pose rooms for the private Ladies page.
 * One new line in POSES, plus five originals, adds a room.
 * @typedef {{ id: string, pose: string, palette: string, title: string, spoken: string, ar: number, src480: string, src960: string, src1600: string, src3840: string, srcFull: string }} LadyWork
 * @typedef {{ id: string, name: string, type: string, typeLabel: string, salon?: boolean }} LadyRoom
 */

import catalog from '../../art-masters/ladies/ladies.json';

/** @type {[string, string][]} */
export const PALETTES = [
  ['mono', 'Mono'],
  ['blush', 'Blush'],
  ['noir', 'Noir'],
  ['rouge', 'Rouge'],
  ['blanc', 'Blanc'],
];

/** @type {[string, string, string, string][]} */
export const POSES = [
  ['ear', 'Ear', 'dark', 'Dark room'],
  ['cheek', 'Cheek', 'cool', 'Cool room'],
  ['lips', 'Lips', 'warm', 'Warm room'],
  ['eye', 'Eye', 'pale', 'Pale room'],
];

/** One map for every visible name. Ear Sophie, Cheek Nina, Lips Ava, Eye Ivy. */
export const NAMES = {
  ear: 'Sophie',
  cheek: 'Nina',
  lips: 'Ava',
  eye: 'Ivy',
};

const ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
  'seventeen', 'eighteen', 'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** @param {number} n */
export function numberWord(n) {
  const v = Math.round(n);
  if (v < 20) return ONES[v] || String(v);
  const ten = Math.floor(v / 10);
  const one = v % 10;
  if (!TENS[ten]) return String(v);
  return one ? `${TENS[ten]}-${ONES[one]}` : TENS[ten];
}

/** @type {LadyWork[]} */
export const WORKS = POSES.flatMap(([pose, poseLabel]) =>
  PALETTES.map(([palette, paletteLabel]) => {
    const id = `${pose}-${palette}`;
    const meta = catalog[id];
    if (!meta?.v) return null;
    const v = meta.v;
    const look = meta.look;
    const name = NAMES[pose] || poseLabel;
    return {
      id,
      pose,
      palette,
      title: name,
      spoken: `${name}, ${paletteLabel}`,
      ar: 1,
      src480: `/ladies/${id}-480.webp?v=${v}`,
      src960: `/ladies/${id}-960.webp?v=${v}`,
      src1600: `/ladies/${id}-1600.webp?v=${v}`,
      src3840: `/ladies/${id}-3840.jpg?v=${look}`,
      srcFull: `/ladies/${id}-full.jpg?v=${look}`,
    };
  }).filter(Boolean),
);

/** @type {LadyRoom[]} */
export const ROOMS = [
  ...POSES.map(([id, , type, typeLabel]) => ({ id, name: NAMES[id] || id, type, typeLabel })),
  { id: 'all', name: 'All twenty..', type: 'grand', typeLabel: 'Grand room', salon: true },
];

/** @param {string} id */
export function workById(id) {
  return WORKS.find((work) => work.id === id) || null;
}

export function byPoseIds() {
  return WORKS.map((work) => work.id);
}

export function byPaletteIds() {
  /** @type {string[]} */
  const ids = [];
  for (const [palette] of PALETTES) {
    for (const [pose] of POSES) {
      const work = WORKS.find((item) => item.pose === pose && item.palette === palette);
      if (work) ids.push(work.id);
    }
  }
  return ids;
}

/**
 * Salon grids. Anything bigger than the work count is omitted.
 * 5×5 appears only once twenty-five works exist.
 * @param {number} total
 */
export function salonGrids(total) {
  const all = [
    { cols: 2, rows: 2, tip: '2 × 2 · Square of four' },
    { cols: 3, rows: 1, tip: '3 × 1 · Three across' },
    { cols: 3, rows: 2, tip: '3 × 2 · Six, three across' },
    { cols: 2, rows: 3, tip: '2 × 3 · Six, two across' },
    { cols: 3, rows: 3, tip: '3 × 3 · Nine' },
    { cols: 4, rows: 4, tip: '4 × 4 · Sixteen' },
    { cols: 5, rows: 4, tip: `5 × 4 · All ${numberWord(total)}` },
    { cols: 5, rows: 5, tip: `5 × 5 · All ${numberWord(total)}`, min: 25 },
  ];
  return all.filter((grid) => {
    const count = grid.cols * grid.rows;
    if (grid.min && total < grid.min) return false;
    return count <= total;
  });
}

/** Smallest grid that holds every work. */
export function defaultSalonGrid(total) {
  const grids = salonGrids(total);
  const holding = grids.filter((grid) => grid.cols * grid.rows >= total);
  const pool = holding.length ? holding : grids;
  return pool.slice().sort((a, b) => a.cols * a.rows - b.cols * b.rows)[0] || grids[0];
}
