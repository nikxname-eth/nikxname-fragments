/**
 * @typedef {{ id: string, label: string, count: number, cols: number, rows: number, file: string }} HangLayoutDef
 */

/** @type {HangLayoutDef[]} */
export const LAYOUTS = [
  { id: '1', label: 'Single', count: 1, cols: 1, rows: 1, file: 'nikxart-single' },
  { id: '2', label: 'Diptych', count: 2, cols: 2, rows: 1, file: 'nikxart-diptych' },
  { id: '3', label: 'Triptych', count: 3, cols: 3, rows: 1, file: 'nikxart-triptych' },
  { id: '4', label: 'Quadriptych', count: 4, cols: 4, rows: 1, file: 'nikxart-quadriptych' },
  { id: '5', label: 'Pentaptych', count: 5, cols: 5, rows: 1, file: 'nikxart-pentaptych' },
  { id: '2v', label: 'Diptych · stacked', count: 2, cols: 1, rows: 2, file: 'nikxart-diptych-stacked' },
  { id: '3v', label: 'Triptych · stacked', count: 3, cols: 1, rows: 3, file: 'nikxart-triptych-stacked' },
  { id: '2x2', label: 'Square of four', count: 4, cols: 2, rows: 2, file: 'nikxart-square-of-four' },
];

/** @param {string | number | null | undefined} id @returns {HangLayoutDef} */
export function layoutFor(id) {
  const key = String(id ?? '');
  const found = LAYOUTS.find((layout) => layout.id === key);
  if (found) return found;
  const count = Number(key);
  const row = LAYOUTS.find((layout) => layout.rows === 1 && layout.count === count);
  return row || LAYOUTS[0];
}

/**
 * Largest row's sum of aspect ratios. A single row is today's sum.
 * @param {number[]} ars
 * @param {{ cols: number, rows: number }} layout
 */
export function largestRowSum(ars, layout) {
  let max = 0;
  for (let r = 0; r < layout.rows; r++) {
    let sum = 0;
    for (let c = 0; c < layout.cols; c++) {
      const ar = ars[r * layout.cols + c];
      sum += typeof ar === 'number' && ar > 0 ? ar : 0;
    }
    if (sum > max) max = sum;
  }
  return max;
}

/**
 * Wall around a multi-row crop, then a scale that fits the long side and the pixel cap.
 * Canvas sides are floored to even numbers. `s` is the scale before that floor.
 * @param {{ w: number, h: number }} box
 * @param {{ rows?: number }} layout
 * @param {{ long: number, pixels: number, minLong?: number }} target
 * @returns {{ W: number, H: number, s: number, canvasW: number, canvasH: number, ox: number, oy: number }}
 */
export function exportBox(box, layout, target) {
  const w = box.w;
  const h = box.h;
  const m = 0.075 * Math.max(w, h);
  let W = w + 2 * m;
  let H = h + 2 * m;
  if (W / H < 9 / 16) W = (H * 9) / 16;
  let s = target.long / Math.max(W, H);
  if (W * H * s * s > target.pixels) s = Math.sqrt(target.pixels / (W * H));
  let canvasW = Math.floor((W * s) / 2) * 2;
  let canvasH = Math.floor((H * s) / 2) * 2;
  if (target.minLong) {
    const long = Math.max(canvasW, canvasH);
    if (long > 0 && long < target.minLong) {
      const grown = s * (target.minLong / long);
      const gw = Math.floor((W * grown) / 2) * 2;
      const gh = Math.floor((H * grown) / 2) * 2;
      if (gw * gh <= target.pixels && Math.max(gw, gh) <= target.long) {
        s = grown;
        canvasW = gw;
        canvasH = gh;
      }
    }
  }
  return {
    W,
    H,
    s,
    canvasW,
    canvasH,
    ox: (W - w) / 2,
    oy: (H - h) / 2,
  };
}

const WALL_LAYOUTS_KEY = 'ex-wall-layouts';

/** @returns {Record<string, string>} */
export function readWallLayouts() {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(WALL_LAYOUTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    /** @type {Record<string, string>} */
    const out = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string') out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

/** @param {string} wallId @param {string} layoutId */
export function writeWallLayout(wallId, layoutId) {
  if (typeof localStorage === 'undefined' || !wallId) return;
  const map = readWallLayouts();
  map[wallId] = layoutId;
  localStorage.setItem(WALL_LAYOUTS_KEY, JSON.stringify(map));
}
