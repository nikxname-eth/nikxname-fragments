/**
 * Ladies hang orders. Phase 0 is the canonical grid for each shape.
 * Later phases rotate the fair subset, the direction, and the Ladies.
 * Pose ids stay as they are. Only the cell order changes.
 */

const LADIES = ['eye', 'ear', 'cheek', 'lips'];
const S = ['blanc', 'mono', 'blush', 'rouge', 'noir'];
const LIGHTS = ['blanc', 'mono', 'blush'];
const DARKS = ['rouge', 'noir'];
const PAIRS = [[0, 2], [1, 3], [2, 4], [0, 3], [1, 4]];
const TRIPLES = [[0, 2, 4], [0, 1, 3], [1, 3, 4], [0, 2, 3], [1, 2, 4]];
const OMIT = [2, 0, 4, 1, 3];

/** Checker phase-0 Ladies. Later phases rotate these indexes. */
const CHECKER_BASE = {
  '2x2': [0, 1, 2, 3],
  '3x1': [0, 1, 2],
  '3x2': [0, 1, 2, 3, 0, 3],
  '3x3': [0, 1, 2, 3, 0, 3, 1, 2, 0],
};

function mod(n, m) {
  return ((n % m) + m) % m;
}

function workId(lady, palette) {
  return `${lady}-${palette}`;
}

function shuffle(list, rng) {
  const next = [...list];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const hold = next[i];
    next[i] = next[j];
    next[j] = hold;
  }
  return next;
}

/** Fair palette subset of size k at phase p. */
function fairPalette(k, p) {
  const phase = p < 0 ? 0 : p;
  if (k <= 1) return [S[mod(phase, 5)]];
  if (k === 2) {
    const pair = PAIRS[mod(phase, 5)].map((i) => S[i]);
    if (mod(phase, 10) >= 5) pair.reverse();
    return pair;
  }
  if (k === 3) {
    const triple = TRIPLES[mod(phase, 5)].map((i) => S[i]);
    if (mod(phase, 10) >= 5) triple.reverse();
    return triple;
  }
  if (k === 4) {
    const omit = OMIT[mod(phase, 5)];
    const rest = S.filter((_, i) => i !== omit);
    if (mod(phase, 10) >= 5) rest.reverse();
    return rest;
  }
  const all = [...S];
  if (mod(phase, 2) === 1) all.reverse();
  return all;
}

/**
 * Sweep's four-palette phase 0 omits Rouge, so a 2×2 reads
 * Blanc, Blush / Mono, Noir. Later phases walk the same omit cycle.
 */
function sweepPalette(k, p) {
  if (k !== 4) return fairPalette(k, p);
  const cycle = [3, 2, 0, 4, 1];
  const omit = cycle[mod(p, 5)];
  const rest = S.filter((_, i) => i !== omit);
  if (mod(p, 10) >= 5) rest.reverse();
  return rest;
}

function transpose(ids, cols, rows) {
  const out = [];
  for (let r = 0; r < cols; r += 1) {
    for (let c = 0; c < rows; c += 1) out.push(ids[c * cols + r]);
  }
  return out;
}

function cellsOk(ladies, palettes, cols, rows) {
  const n = ladies.length;
  if (palettes.length !== n) return false;
  const seen = new Set();
  const counts = {};
  for (let i = 0; i < n; i += 1) {
    const wid = workId(ladies[i], palettes[i]);
    if (seen.has(wid)) return false;
    seen.add(wid);
    counts[ladies[i]] = (counts[ladies[i]] || 0) + 1;
    const r = Math.floor(i / cols);
    const c = i % cols;
    if (c + 1 < cols && ladies[i + 1] === ladies[i]) return false;
    if (r + 1 < rows && ladies[i + cols] === ladies[i]) return false;
  }
  const vals = Object.values(counts);
  if (!vals.length) return false;
  const max = Math.max(...vals);
  const min = Math.min(...vals);
  if (max - min > 1) return false;
  if (max > Math.ceil(n / 4)) return false;
  if (vals.length < Math.min(n, 4)) return false;
  return true;
}

function spreadSafe(cols, rows, p, palettes) {
  const makers = [
    (r, c, shift) => mod(shift + r * cols + c, 4),
    (r, c, shift) => mod(shift + r + 2 * c, 4),
    (r, c, shift) => mod(shift + 2 * r + c, 4),
    (r, c, shift) => mod(shift + r + 3 * c, 4),
    (r, c, shift) => mod(shift + 2 * r + 3 * c, 4),
  ];
  for (let m = 0; m < makers.length; m += 1) {
    const make = makers[m];
    for (let extra = 0; extra < 4; extra += 1) {
      const shift = mod(p + extra, 4);
      const ladies = [];
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) ladies.push(LADIES[make(r, c, shift)]);
      }
      if (cellsOk(ladies, palettes, cols, rows)) return ladies;
    }
  }
  return backtrackLadies(palettes, cols, rows) || Array.from({ length: palettes.length }, (_, i) => LADIES[mod(p + i, 4)]);
}

function backtrackLadies(palettes, cols, rows) {
  const n = palettes.length;
  const cap = Math.ceil(n / 4);
  const need = Math.min(n, 4);
  const ladies = Array(n).fill('');
  const counts = {};
  let nodes = 0;
  const rec = (i) => {
    if (++nodes > 6000) return false;
    if (i === n) {
      const vals = Object.values(counts);
      if (vals.length < need) return false;
      return Math.max(...vals) - Math.min(...vals) <= 1;
    }
    const r = Math.floor(i / cols);
    const c = i % cols;
    for (let k = 0; k < 4; k += 1) {
      const lady = LADIES[k];
      if ((counts[lady] || 0) >= cap) continue;
      if (c > 0 && ladies[i - 1] === lady) continue;
      if (r > 0 && ladies[i - cols] === lady) continue;
      const wid = workId(lady, palettes[i]);
      let used = false;
      for (let j = 0; j < i; j += 1) {
        if (workId(ladies[j], palettes[j]) === wid) used = true;
      }
      if (used) continue;
      const soFar = Object.keys(counts).length + (counts[lady] ? 0 : 1);
      if (soFar + (n - i - 1) < need) continue;
      ladies[i] = lady;
      counts[lady] = (counts[lady] || 0) + 1;
      if (rec(i + 1)) return true;
      counts[lady] -= 1;
      if (!counts[lady]) delete counts[lady];
      ladies[i] = '';
    }
    return false;
  };
  return rec(0) ? ladies : null;
}

function zip(ladies, palettes) {
  return ladies.map((lady, i) => workId(lady, palettes[i]));
}

function isSpectrumProduct(cols, rows) {
  return (cols === 3 && rows === 3) || (cols === 4 && rows === 4) || (cols === 4 && rows === 5);
}

function productSpectrum(cols, rows, p) {
  const ladies = Array.from({ length: cols }, (_, i) => LADIES[mod(p + i, 4)]);
  const pals = fairPalette(rows, p);
  const ids = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) ids.push(workId(ladies[c], pals[Math.min(r, pals.length - 1)]));
  }
  return ids;
}

function buildSpectrum(cols, rows, p, scope) {
  if (!scope.lady && isSpectrumProduct(cols, rows)) return productSpectrum(cols, rows, p);
  const n = cols * rows;
  const sub = fairPalette(Math.min(n, 5), p);
  const palettes = [];
  for (let i = 0; i < n; i += 1) {
    palettes.push(sub[Math.min(sub.length - 1, Math.floor((i * sub.length) / n))]);
  }
  const ladies = scope.lady
    ? Array(n).fill(scope.lady)
    : spreadSafe(cols, rows, p, palettes);
  return zip(ladies, palettes);
}

function checkerPalettes(cols, rows, p) {
  const n = cols * rows;
  const lightAt = [];
  const darkAt = [];
  for (let i = 0; i < n; i += 1) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    if ((r + c) % 2 === 0) lightAt.push(i);
    else darkAt.push(i);
  }
  const lo = mod(p, 3);
  const dOff = mod(p, 2);
  const lightSeq = [0, 1, 2].map((i) => LIGHTS[(lo + i) % 3]);
  const darkSeq = [0, 1].map((i) => DARKS[(dOff + i) % 2]);
  const palettes = Array(n).fill('');
  lightAt.forEach((idx, i) => {
    palettes[idx] = lightSeq[i % lightSeq.length];
  });
  darkAt.forEach((idx, i) => {
    palettes[idx] = darkSeq[i % darkSeq.length];
  });
  return palettes;
}

function checkerLadies(cols, rows, palettes, p) {
  const base = CHECKER_BASE[`${cols}x${rows}`];
  if (base) {
    for (let extra = 0; extra < 4; extra += 1) {
      const ladies = base.map((i) => LADIES[mod(i + p + extra, 4)]);
      if (cellsOk(ladies, palettes, cols, rows)) return ladies;
    }
  }
  return spreadSafe(cols, rows, p, palettes);
}

function checkerFull(p) {
  const lo = mod(p, 3);
  const dOff = mod(p, 2);
  let rows = [
    LIGHTS[lo % 3],
    DARKS[dOff % 2],
    LIGHTS[(lo + 1) % 3],
    DARKS[(dOff + 1) % 2],
    LIGHTS[(lo + 2) % 3],
  ];
  if (Math.floor(p / 6) % 2 === 1) rows = [...rows].reverse();
  const ladies = [0, 1, 2, 3].map((i) => LADIES[mod(p + i, 4)]);
  const ids = [];
  for (let r = 0; r < 5; r += 1) {
    for (let c = 0; c < 4; c += 1) ids.push(workId(ladies[c], rows[r]));
  }
  return ids;
}

function buildChecker(cols, rows, p, scope) {
  if (!scope.lady && cols === 4 && rows === 5) return checkerFull(p);
  const palettes = checkerPalettes(cols, rows, p);
  const n = cols * rows;
  const ladies = scope.lady
    ? Array(n).fill(scope.lady)
    : checkerLadies(cols, rows, palettes, p);
  return zip(ladies, palettes);
}

function ranksOf(cols, rows, corner) {
  const cells = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const cc = corner ? cols - 1 - c : c;
      cells.push({ r, c, a: r + cc, b: cc });
    }
  }
  cells.sort((x, y) => x.a - y.a || x.b - y.b);
  const rank = Array(cols * rows);
  cells.forEach((cell, i) => {
    rank[cell.r * cols + cell.c] = i;
  });
  return rank;
}

function sweepLine(cols, rows, p, scope) {
  const n = cols * rows;
  const sub = [...fairPalette(Math.min(n, 5), p + 1)].reverse();
  const palettes = [];
  for (let i = 0; i < n; i += 1) {
    palettes.push(sub[Math.min(sub.length - 1, Math.floor((i * sub.length) / n))]);
  }
  const start = mod(p + 1, 4);
  const ladies = scope.lady
    ? Array(n).fill(scope.lady)
    : Array.from({ length: n }, (_, i) => LADIES[mod(start + i, 4)]);
  return zip(ladies, palettes);
}

function sweepFull(p) {
  const offset = mod(p, 5);
  const reverse = Math.floor(p / 5) % 2 === 1;
  const corner = Math.floor(p / 10) % 2 === 1;
  const ladies = [0, 1, 2, 3].map((i) => LADIES[mod(p + i, 4)]);
  const ids = [];
  for (let r = 0; r < 5; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      const cc = corner ? 3 - c : c;
      const along = reverse ? 4 - r + cc : r + cc;
      ids.push(workId(ladies[c], S[mod(along + offset, 5)]));
    }
  }
  return ids;
}

function buildSweep(cols, rows, p, scope) {
  if (!scope.lady && cols === 4 && rows === 5) return sweepFull(p);
  if (rows === 1 || cols === 1) return sweepLine(cols, rows, p, scope);
  const n = cols * rows;
  const k = Math.min(n, 5);
  const sub = k === 4 ? sweepPalette(4, p) : fairPalette(k, p);
  const rank = ranksOf(cols, rows, mod(p, 2));
  const palettes = rank.map((rv) => sub[Math.min(sub.length - 1, Math.floor((rv * sub.length) / n))]);
  const ladies = scope.lady
    ? Array(n).fill(scope.lady)
    : spreadSafe(cols, rows, p, palettes);
  return zip(ladies, palettes);
}

function buildOrder(option, cols, rows, phase, scope) {
  const box = scope || {};
  if (!box.lady && cols === 2 && rows === 3) {
    return transpose(buildOrder(option, 3, 2, phase, box), 3, 2);
  }
  if (option === 'checkerboard') return buildChecker(cols, rows, phase, box);
  if (option === 'sweep') return buildSweep(cols, rows, phase, box);
  return buildSpectrum(cols, rows, phase, box);
}

function neighbourOk(ids, cols, rows, allowColumnLady) {
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const [lady, palette] = ids[r * cols + c].split('-');
      if (c + 1 < cols) {
        const [lady2, palette2] = ids[r * cols + c + 1].split('-');
        if (lady2 === lady || palette2 === palette) return false;
      }
      if (r + 1 < rows) {
        const [lady2, palette2] = ids[(r + 1) * cols + c].split('-');
        if (palette2 === palette) return false;
        if (!allowColumnLady && lady2 === lady) return false;
      }
    }
  }
  return true;
}

function shuffleFull(rng) {
  const ladies = shuffle(LADIES, rng);
  const step = 1 + Math.floor(rng() * 4);
  let columns = null;
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const offsets = shuffle([0, 1, 2, 3, 4], rng).slice(0, 4);
    const next = offsets.map((offset) => Array.from({ length: 5 }, (_, r) => S[mod(offset + r * step, 5)]));
    let ok = true;
    for (let r = 0; r < 5; r += 1) {
      const seen = new Set();
      for (let c = 0; c < 4; c += 1) {
        if (seen.has(next[c][r])) ok = false;
        seen.add(next[c][r]);
      }
    }
    if (ok) {
      columns = next;
      break;
    }
  }
  if (!columns) {
    columns = [0, 1, 2, 3].map((offset) => Array.from({ length: 5 }, (_, r) => S[mod(offset + r * 2, 5)]));
  }
  const ids = [];
  for (let r = 0; r < 5; r += 1) {
    for (let c = 0; c < 4; c += 1) ids.push(workId(ladies[c], columns[c][r]));
  }
  return ids;
}

function shuffleDraw(cols, rows, rng, scope) {
  const n = cols * rows;
  if (scope.lady) {
    const sub = fairPalette(Math.min(n, 5), Math.floor(rng() * 10));
    const order = shuffle(sub, rng);
    return order.map((palette) => workId(scope.lady, palette));
  }
  if (cols === 4 && rows === 5) return shuffleFull(rng);
  const cap = Math.ceil(n / 4);
  const needL = Math.min(n, 4);
  const needP = Math.min(n, 5);
  const ladies = shuffle(LADIES, rng);
  const pals = shuffle(S, rng);
  const ids = Array(n).fill('');
  const used = new Set();
  const counts = {};
  let nodes = 0;
  const rec = (i) => {
    if (++nodes > 8000) return false;
    if (i === n) {
      const ls = new Set(ids.map((item) => item.split('-')[0]));
      const ps = new Set(ids.map((item) => item.split('-')[1]));
      if (ls.size < needL || ps.size < needP) return false;
      const vals = Object.values(counts);
      return Math.max(...vals) - Math.min(...vals) <= 1;
    }
    const r = Math.floor(i / cols);
    const c = i % cols;
    const neigh = [];
    if (c > 0) neigh.push(ids[i - 1]);
    if (r > 0) neigh.push(ids[i - cols]);
    const cands = [];
    for (let a = 0; a < ladies.length; a += 1) {
      const lady = ladies[a];
      if ((counts[lady] || 0) >= cap) continue;
      for (let b = 0; b < pals.length; b += 1) {
        const palette = pals[b];
        const wid = workId(lady, palette);
        if (used.has(wid)) continue;
        let bad = false;
        for (let k = 0; k < neigh.length; k += 1) {
          const [lady2, palette2] = neigh[k].split('-');
          if (lady2 === lady || palette2 === palette) bad = true;
        }
        if (!bad) cands.push(wid);
      }
    }
    for (let a = cands.length - 1; a > 0; a -= 1) {
      const b = Math.floor(rng() * (a + 1));
      const hold = cands[a];
      cands[a] = cands[b];
      cands[b] = hold;
    }
    const limit = Math.min(cands.length, 6);
    for (let k = 0; k < limit; k += 1) {
      const wid = cands[k];
      const lady = wid.split('-')[0];
      ids[i] = wid;
      used.add(wid);
      counts[lady] = (counts[lady] || 0) + 1;
      if (rec(i + 1)) return true;
      counts[lady] -= 1;
      used.delete(wid);
      ids[i] = '';
    }
    return false;
  };
  return rec(0) ? ids.slice() : null;
}

function freshEnough(ids, previous, count) {
  if (!previous.length) return true;
  if (count <= 1) return previous.every((hang) => hang[0] !== ids[0]);
  const need = Math.ceil(count / 3);
  return previous.every((hang) => {
    let diff = 0;
    const n = Math.min(count, hang.length);
    for (let i = 0; i < n; i += 1) if (hang[i] !== ids[i]) diff += 1;
    diff += Math.max(0, count - hang.length);
    return diff >= need;
  });
}

function diffCount(ids, hang, count) {
  if (!hang) return count;
  let diff = 0;
  const n = Math.min(count, hang.length, ids.length);
  for (let i = 0; i < n; i += 1) if (hang[i] !== ids[i]) diff += 1;
  diff += Math.max(0, count - hang.length);
  return diff;
}

function slotOf(raw) {
  if (!raw) return { lists: [], phase: -1 };
  if (Array.isArray(raw)) return { lists: raw, phase: raw.length ? 0 : -1 };
  return {
    lists: raw.lists || [],
    phase: typeof raw.phase === 'number' ? raw.phase : -1,
  };
}

function pad(visible, scope) {
  if (scope.lady) {
    const rest = S.map((palette) => workId(scope.lady, palette)).filter((item) => !visible.includes(item));
    return [...visible, ...rest];
  }
  const used = new Set(visible);
  const rest = [];
  for (let a = 0; a < LADIES.length; a += 1) {
    for (let b = 0; b < S.length; b += 1) {
      const item = workId(LADIES[a], S[b]);
      if (!used.has(item)) rest.push(item);
    }
  }
  return [...visible, ...rest];
}

function commit(book, key, visible, phase, scope) {
  const byKey = { ...(book.byKey || {}) };
  const prev = slotOf(byKey[key]);
  byKey[key] = {
    lists: [visible, ...(prev.lists || [])].slice(0, 3),
    phase,
  };
  return {
    ids: pad(visible, scope),
    memory: { byKey },
  };
}

function periodOf() {
  return 20;
}

/** A stable first hang, shared by the server and the browser. */
export function openingHang(cols, rows) {
  return buildOrder('spectrum', cols, rows, 0, {}).slice(0, cols * rows);
}

/**
 * @param {'spectrum'|'checkerboard'|'sweep'|'shuffle'} option
 * @param {number} cols
 * @param {number} rows
 * @param {{ byKey?: Record<string, { lists: string[][], phase: number } | string[][]> }} memory
 * @param {() => number} [rng]
 * @param {{ lady?: string }} [scope] One Lady, or the Grand room when omitted.
 */
export function drawHang(option, cols, rows, memory, rng = Math.random, scope) {
  const box = scope || {};
  const key = `${box.lady ? `${box.lady}:` : ''}${cols}x${rows}:${option}`;
  const book = memory || {};
  const rec = slotOf(book.byKey && book.byKey[key]);
  const lists = rec.lists || [];
  const count = cols * rows;

  if (option === 'shuffle') {
    let best = null;
    let bestDiff = -1;
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const built = shuffleDraw(cols, rows, rng, box);
      if (!built || built.length < count) continue;
      const visible = built.slice(0, count);
      if (!box.lady && cols === 4 && rows === 5 && !neighbourOk(visible, cols, rows, true)) continue;
      if (!box.lady && !(cols === 4 && rows === 5) && !neighbourOk(visible, cols, rows, false)) continue;
      const diff = diffCount(visible, lists[0], count);
      if (diff > bestDiff) {
        best = visible;
        bestDiff = diff;
      }
      if (freshEnough(visible, lists, count)) return commit(book, key, visible, rec.phase, box);
    }
    const visible = best || buildOrder('spectrum', cols, rows, 0, box).slice(0, count);
    return commit(book, key, visible, rec.phase, box);
  }

  const period = periodOf();
  let phase = rec.phase + 1;
  let best = null;
  let bestDiff = -1;
  let bestPhase = phase;
  for (let i = 0; i < period; i += 1) {
    const built = buildOrder(option, cols, rows, phase, box).slice(0, count);
    const diff = diffCount(built, lists[0], count);
    if (diff > bestDiff) {
      best = built;
      bestDiff = diff;
      bestPhase = phase;
    }
    if (freshEnough(built, lists, count)) return commit(book, key, built, phase, box);
    phase += 1;
  }
  return commit(book, key, best || buildOrder(option, cols, rows, 0, box).slice(0, count), bestPhase, box);
}
