/**
 * Grand-room arrangement. Every tap draws new settings and a valid hang.
 * Pose ids and file names stay as they are. Only the cell order changes.
 */

const POSES = ['eye', 'ear', 'cheek', 'lips'];
const VALUE = ['blanc', 'mono', 'blush', 'rouge', 'noir'];
const LIGHT = ['blanc', 'mono'];
const DARK = ['rouge', 'noir'];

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

function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    const t = y;
    y = x % t;
    x = t;
  }
  return x;
}

function workId(pose, palette) {
  return `${pose}-${palette}`;
}

function bandOf(palette) {
  if (palette === 'blush') return 'mid';
  if (palette === 'blanc' || palette === 'mono') return 'light';
  return 'dark';
}

function subsetsOf(k) {
  const out = [];
  const rec = (start, acc) => {
    if (acc.length === k) {
      out.push(acc.slice());
      return;
    }
    for (let i = start; i <= VALUE.length - (k - acc.length); i += 1) {
      acc.push(VALUE[i]);
      rec(i + 1, acc);
      acc.pop();
    }
  };
  if (k >= 1 && k <= VALUE.length) rec(0, []);
  return out;
}

function withEnds(list) {
  const both = list.filter((row) => row.includes('blanc') && row.includes('noir'));
  return both.length ? both : list;
}

function hardOk(ids, count) {
  const visible = ids.slice(0, count);
  if (visible.length !== count || visible.some((id) => !id)) return false;
  if (new Set(visible).size !== count) return false;
  return visible.every((id) => {
    const [pose, palette] = id.split('-');
    return POSES.includes(pose) && VALUE.includes(palette);
  });
}

function hasEnds(ids, count) {
  if (count < 4) return true;
  const visible = ids.slice(0, count);
  return visible.some((id) => id.endsWith('-blanc')) && visible.some((id) => id.endsWith('-noir'));
}

function touchOk(ids, cols, rows) {
  const at = (r, c) => ids[r * cols + c];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const [pose, palette] = at(r, c).split('-');
      const band = bandOf(palette);
      for (const [dr, dc] of [[1, 0], [0, 1]]) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr >= rows || cc >= cols) continue;
        const [pose2, palette2] = at(rr, cc).split('-');
        if (pose2 === pose && bandOf(palette2) === band) return false;
      }
    }
  }
  return true;
}

function spreadOk(ids, count) {
  const counts = {};
  for (let i = 0; i < count; i += 1) {
    const palette = ids[i].split('-')[1];
    counts[palette] = (counts[palette] || 0) + 1;
  }
  const used = Object.values(counts);
  if (!used.length) return false;
  const max = Math.max(...used);
  const cap = Math.ceil(count / Math.min(VALUE.length, count)) + 1;
  return max <= cap;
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

function paint(cols, rows, orient, ladies, palettes) {
  const ids = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const lady = orient === 'x' ? ladies[r] : ladies[c];
      const palette = orient === 'x' ? palettes[c] : palettes[r];
      ids.push(workId(lady, palette));
    }
  }
  return ids;
}

function buildSpectrum(cols, rows, rng) {
  const count = cols * rows;
  if (rows === 1 || cols === 1) {
    const k = Math.min(count, VALUE.length);
    const pool = count >= 4 ? withEnds(subsetsOf(k)) : subsetsOf(k);
    const shown = rng() < 0.5 ? [...pick(rng, pool)].reverse() : pick(rng, pool);
    const ladies = shuffle(POSES, rng);
    const used = new Set();
    const ids = [];
    for (let i = 0; i < count; i += 1) {
      const palette = shown[Math.min(i, shown.length - 1)];
      let placed = '';
      for (let t = 0; t < ladies.length; t += 1) {
        const lady = ladies[(i + t) % ladies.length];
        if (i > 0 && lady === ids[i - 1].split('-')[0]) continue;
        const id = workId(lady, palette);
        if (used.has(id)) continue;
        placed = id;
        break;
      }
      if (!placed) return null;
      used.add(placed);
      ids.push(placed);
    }
    return { ids, system: 'spectrum' };
  }
  const orients = [];
  if (cols <= VALUE.length && rows <= POSES.length) orients.push('x');
  if (rows <= VALUE.length && cols <= POSES.length) orients.push('y');
  if (!orients.length) return null;
  const orient = pick(rng, orients);
  const pLen = orient === 'x' ? cols : rows;
  const lLen = orient === 'x' ? rows : cols;
  const pool = cols * rows >= 4 ? withEnds(subsetsOf(pLen)) : subsetsOf(pLen);
  let shown = pick(rng, pool);
  if (rng() < 0.5) shown = [...shown].reverse();
  const ladies = shuffle(POSES, rng).slice(0, lLen);
  const ids = paint(cols, rows, orient, ladies, shown);
  if (!hardOk(ids, count)) return null;
  return { ids, system: 'spectrum' };
}

function mirrorAxes(cols, rows) {
  const axes = [];
  if (cols >= 2 && rows <= POSES.length && Math.floor(cols / 2) <= 2) axes.push('x');
  if (rows >= 2 && cols <= POSES.length && Math.floor(rows / 2) <= 2) axes.push('y');
  return axes;
}

function buildMirror(cols, rows, rng) {
  const axes = mirrorAxes(cols, rows);
  if (!axes.length) return null;
  const axis = pick(rng, axes);
  const edge = rng() < 0.5 ? 'dark' : 'light';
  const other = edge === 'dark' ? 'light' : 'dark';
  const len = axis === 'x' ? cols : rows;
  const lines = axis === 'x' ? rows : cols;
  const mid = len % 2 ? (len - 1) / 2 : -1;
  const half = Math.floor(len / 2);
  const ladies = shuffle(POSES, rng).slice(0, lines);
  if (ladies.length < lines) return null;
  const grid = Array.from({ length: rows }, () => Array(cols).fill(''));
  const bands = {
    dark: shuffle(DARK, rng),
    light: shuffle(LIGHT, rng),
  };
  const lineBand = (line) => {
    if (half >= 2) return null;
    if (lines <= 1) return edge;
    if (line === 0) return edge;
    if (line === lines - 1) return lines === 2 ? other : edge;
    return other;
  };
  const put = (line, index, id) => {
    if (axis === 'x') grid[line][index] = id;
    else grid[index][line] = id;
  };
  for (let line = 0; line < lines; line += 1) {
    const lady = ladies[line];
    for (let d = 0; d < half; d += 1) {
      const band = lineBand(line) || (d % 2 === 0 ? edge : other);
      const [first, second] = bands[band];
      const flip = rng() < 0.5;
      put(line, d, workId(lady, flip ? second : first));
      put(line, len - 1 - d, workId(lady, flip ? first : second));
    }
    if (mid >= 0) put(line, mid, workId(lady, 'blush'));
  }
  const ids = grid.flat();
  if (!hardOk(ids, cols * rows)) return null;
  return { ids, system: 'mirror' };
}

function buildChecker(cols, rows, rng) {
  const start = rng() < 0.5 ? 'light' : 'dark';
  const phases = {
    light: rng() < 0.5 ? ['blanc', 'mono'] : ['mono', 'blanc'],
    dark: rng() < 0.5 ? ['rouge', 'noir'] : ['noir', 'rouge'],
  };
  const spine = rows >= 3 && rows % 2 === 1 ? (rows - 1) / 2 : -1;
  const palettes = Array.from({ length: rows }, () => Array(cols).fill(''));
  const counts = { blanc: 0, mono: 0, blush: 0, rouge: 0, noir: 0 };
  let lightI = 0;
  let darkI = 0;
  const take = (band, cursor) => {
    const pair = phases[band];
    let palette = pair[cursor % 2];
    if (counts[palette] >= 4) palette = pair[(cursor + 1) % 2];
    if (counts[palette] >= 4) palette = 'blush';
    if (counts[palette] >= 4) return '';
    counts[palette] += 1;
    return palette;
  };
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (r === spine) {
        if (counts.blush >= 4) return null;
        counts.blush += 1;
        palettes[r][c] = 'blush';
        continue;
      }
      const band = (r + c) % 2 === 0 ? start : start === 'light' ? 'dark' : 'light';
      const palette = band === 'light' ? take('light', lightI) : take('dark', darkI);
      if (band === 'light') lightI += 1;
      else darkI += 1;
      if (!palette) return null;
      palettes[r][c] = palette;
    }
  }
  const ladyOrder = shuffle(POSES, rng);
  const ladies = Array.from({ length: rows }, () => Array(cols).fill(''));
  const used = new Set();
  let nodes = 0;
  const place = (i) => {
    if (i === cols * rows) return true;
    if (++nodes > 30000) return false;
    const r = Math.floor(i / cols);
    const c = i % cols;
    const shift = (r * 3 + c) % ladyOrder.length;
    for (let k = 0; k < ladyOrder.length; k += 1) {
      const lady = ladyOrder[(shift + k) % ladyOrder.length];
      const id = workId(lady, palettes[r][c]);
      if (used.has(id)) continue;
      let blocked = false;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue;
        if (ladies[rr][cc] === lady) blocked = true;
      }
      if (blocked) continue;
      ladies[r][c] = lady;
      used.add(id);
      if (place(i + 1)) return true;
      used.delete(id);
      ladies[r][c] = '';
    }
    return false;
  };
  if (!place(0)) return null;
  const ids = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) ids.push(workId(ladies[r][c], palettes[r][c]));
  }
  return { ids, system: 'checkerboard' };
}

function buildSweep(cols, rows, rng) {
  const orients = [];
  if (cols <= VALUE.length && rows <= POSES.length) orients.push('row');
  if (rows <= VALUE.length && cols <= POSES.length) orients.push('col');
  if (!orients.length) return null;
  const orient = pick(rng, orients);
  const lineLen = orient === 'row' ? cols : rows;
  const lineCount = orient === 'row' ? rows : cols;
  const pool = cols * rows >= 4 ? withEnds(subsetsOf(lineLen)) : subsetsOf(lineLen);
  let shown = pick(rng, pool);
  if (rng() < 0.5) shown = [...shown].reverse();
  const steps = [1];
  if (gcd(2, lineLen) === 1) steps.push(2);
  const step = pick(rng, steps);
  const ladies = shuffle(POSES, rng).slice(0, lineCount);
  const ids = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const line = orient === 'row' ? r : c;
      const index = orient === 'row' ? c : r;
      const palette = shown[(index + line * step) % lineLen];
      ids.push(workId(ladies[line], palette));
    }
  }
  if (!hardOk(ids, cols * rows)) return null;
  return { ids, system: 'sweep' };
}

function buildSitter(cols, rows, rng, recent) {
  const small = cols < 3 || rows < 3;
  const orients = shuffle(
    [
      rows <= VALUE.length && cols <= POSES.length ? 'col' : '',
      cols <= VALUE.length && rows <= POSES.length ? 'row' : '',
    ].filter(Boolean),
    rng,
  );
  const sitters = [];
  for (const pose of shuffle(POSES, rng)) {
    for (const palette of shuffle(VALUE, rng)) {
      const id = workId(pose, palette);
      if ((recent || []).includes(id)) continue;
      sitters.push({ pose, palette, id });
    }
  }
  for (const orient of orients) {
    for (const sitter of sitters) {
      const built = placeSitter(cols, rows, orient, sitter, small, rng);
      if (built) return built;
    }
  }
  return null;
}

function placeSitter(cols, rows, orient, sitter, small, rng) {
  const lineLen = orient === 'col' ? rows : cols;
  const lineCount = orient === 'col' ? cols : rows;
  if (lineLen > VALUE.length || lineCount > POSES.length || lineLen < 1) return null;
  const subs = shuffle(subsetsOf(lineLen).filter((row) => row.includes(sitter.palette)), rng);
  const ladySlots = [];
  for (let i = 0; i < lineCount; i += 1) {
    if (small || (i > 0 && i < lineCount - 1)) ladySlots.push(i);
  }
  for (const sub of subs) {
    for (const reverse of shuffle([false, true], rng)) {
      const shown = reverse ? [...sub].reverse() : sub;
      const along = shown.indexOf(sitter.palette);
      if (!small && (along <= 0 || along >= lineLen - 1)) continue;
      for (const ladyAt of shuffle(ladySlots, rng)) {
        const others = shuffle(POSES.filter((pose) => pose !== sitter.pose), rng);
        if (others.length < lineCount - 1) continue;
        const lineLadies = Array(lineCount).fill('');
        lineLadies[ladyAt] = sitter.pose;
        let cursor = 0;
        for (let i = 0; i < lineCount; i += 1) {
          if (i !== ladyAt) lineLadies[i] = others[cursor++];
        }
        const ids = [];
        for (let r = 0; r < rows; r += 1) {
          for (let c = 0; c < cols; c += 1) {
            const lady = orient === 'col' ? lineLadies[c] : lineLadies[r];
            const palette = orient === 'col' ? shown[r] : shown[c];
            ids.push(workId(lady, palette));
          }
        }
        const sr = orient === 'col' ? along : ladyAt;
        const sc = orient === 'col' ? ladyAt : along;
        if (ids[sr * cols + sc] !== sitter.id) continue;
        if (!hardOk(ids, cols * rows)) continue;
        return { ids, system: 'sitter', sitter: sitter.id };
      }
    }
  }
  return null;
}

function buildSystem(system, cols, rows, rng, memory) {
  if (system === 'mirror') return buildMirror(cols, rows, rng);
  if (system === 'checkerboard') return buildChecker(cols, rows, rng);
  if (system === 'sweep') return buildSweep(cols, rows, rng);
  if (system === 'sitter') return buildSitter(cols, rows, rng, memory.sitters || []);
  return buildSpectrum(cols, rows, rng);
}

/** A stable first hang, shared by the server and the browser. */
export function openingHang(cols, rows) {
  const count = cols * rows;
  if (rows === 1 || cols === 1) {
    const shown = VALUE.slice(0, Math.min(count, VALUE.length));
    return Array.from({ length: count }, (_, i) => workId(POSES[i % POSES.length], shown[Math.min(i, shown.length - 1)]));
  }
  const orient = rows <= VALUE.length && cols <= POSES.length ? 'y' : 'x';
  const pLen = orient === 'y' ? rows : cols;
  const lLen = orient === 'y' ? cols : rows;
  const shown = VALUE.slice(0, pLen);
  const ladies = POSES.slice(0, lLen);
  const ids = paint(cols, rows, orient, ladies, shown);
  return hardOk(ids, count) ? ids : VALUE.flatMap((palette) => POSES.map((pose) => workId(pose, palette))).slice(0, count);
}

function restOf(ids, count) {
  const used = new Set(ids.slice(0, count));
  const rest = [];
  for (const pose of POSES) {
    for (const palette of VALUE) {
      const id = workId(pose, palette);
      if (!used.has(id)) rest.push(id);
    }
  }
  return [...ids.slice(0, count), ...rest];
}

/**
 * @param {'spectrum'|'mirror'|'checkerboard'|'sweep'|'sitter'|'shuffle'} option
 * @param {number} cols
 * @param {number} rows
 * @param {{ byKey?: Record<string, string[][]>, shuffle?: string[][], sitters?: string[], lastSystem?: string|null }} memory
 */
export function drawHang(option, cols, rows, memory, rng = Math.random) {
  const count = cols * rows;
  const book = memory || {};
  const key = `${cols}x${rows}:${option}`;
  const own = (book.byKey && book.byKey[key]) || [];
  const blockers = option === 'shuffle' ? [...own, ...(book.shuffle || [])] : own;
  const systems = ['spectrum', 'mirror', 'checkerboard', 'sweep', 'sitter'];
  let last = null;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const relax = attempt < 60 ? 0 : attempt < 68 ? 1 : attempt < 74 ? 2 : 3;
    let system = option;
    if (option === 'shuffle') {
      const pool = systems.filter((name) => name !== book.lastSystem);
      system = pick(rng, pool.length ? pool : systems);
    }
    const built = buildSystem(system, cols, rows, rng, book);
    if (!built || !hardOk(built.ids, count)) continue;
    last = built;
    if (relax < 3 && !hasEnds(built.ids, count)) continue;
    if (relax < 2 && !touchOk(built.ids, cols, rows)) continue;
    if (relax < 1 && !spreadOk(built.ids, count)) continue;
    if (!freshEnough(built.ids, blockers, count) && attempt < 78) continue;
    return commit(option, built, cols, rows, book);
  }
  if (last) return commit(option, last, cols, rows, book);
  const ids = openingHang(cols, rows);
  return commit(option, { ids, system: option === 'shuffle' ? 'spectrum' : option, sitter: null }, cols, rows, book);
}

function commit(option, built, cols, rows, book) {
  const count = cols * rows;
  const visible = built.ids.slice(0, count);
  const full = restOf(visible, count);
  const byKey = { ...(book.byKey || {}) };
  const push = (slot, hang) => {
    byKey[slot] = [hang, ...(byKey[slot] || [])].slice(0, 3);
  };
  push(`${cols}x${rows}:${option}`, visible);
  if (option === 'shuffle') push(`${cols}x${rows}:${built.system}`, visible);
  const shuffleHist = option === 'shuffle' ? [visible, ...(book.shuffle || [])].slice(0, 3) : book.shuffle || [];
  const sitters = built.sitter ? [built.sitter, ...(book.sitters || [])].slice(0, 3) : book.sitters || [];
  return {
    ids: full,
    system: built.system,
    sitter: built.sitter || null,
    memory: {
      byKey,
      shuffle: shuffleHist,
      sitters,
      lastSystem: built.system,
    },
  };
}

export function validSpectrum(ids, cols, rows) {
  const count = cols * rows;
  if (!hardOk(ids, count)) return false;
  if (rows === 1 || cols === 1) {
    const palettes = ids.slice(0, count).map((id) => id.split('-')[1]);
    const indexes = palettes.map((palette) => VALUE.indexOf(palette));
    const forward = indexes.every((value, i) => i === 0 || value >= indexes[i - 1]);
    const reverse = indexes.every((value, i) => i === 0 || value <= indexes[i - 1]);
    if (!forward && !reverse) return false;
    for (let i = 1; i < count; i += 1) {
      if (ids[i].split('-')[0] === ids[i - 1].split('-')[0]) return false;
    }
    return true;
  }
  const rowLadies = new Set();
  let rowOk = true;
  let paletteRow = null;
  for (let r = 0; r < rows; r += 1) {
    const lady = ids[r * cols].split('-')[0];
    const palettes = [];
    for (let c = 0; c < cols; c += 1) {
      const [pose, palette] = ids[r * cols + c].split('-');
      if (pose !== lady) rowOk = false;
      palettes.push(palette);
    }
    rowLadies.add(lady);
    if (!paletteRow) paletteRow = palettes.join(',');
    else if (paletteRow !== palettes.join(',')) rowOk = false;
  }
  if (rowOk && rowLadies.size === rows && ordered(paletteRow.split(','))) return true;
  const colLadies = new Set();
  let colOk = true;
  let paletteCol = null;
  for (let c = 0; c < cols; c += 1) {
    const lady = ids[c].split('-')[0];
    const palettes = [];
    for (let r = 0; r < rows; r += 1) {
      const [pose, palette] = ids[r * cols + c].split('-');
      if (pose !== lady) colOk = false;
      palettes.push(palette);
    }
    colLadies.add(lady);
    if (!paletteCol) paletteCol = palettes.join(',');
    else if (paletteCol !== palettes.join(',')) colOk = false;
  }
  return colOk && colLadies.size === cols && ordered(paletteCol.split(','));
}

function ordered(palettes) {
  const indexes = palettes.map((palette) => VALUE.indexOf(palette));
  const forward = indexes.every((value, i) => i === 0 || value > indexes[i - 1]);
  const reverse = indexes.every((value, i) => i === 0 || value < indexes[i - 1]);
  return forward || reverse;
}

export function validMirror(ids, cols, rows) {
  if (!hardOk(ids, cols * rows)) return false;
  return mirrorAxis(ids, cols, rows, 'x') || mirrorAxis(ids, cols, rows, 'y');
}

function mirrorAxis(ids, cols, rows, axis) {
  const len = axis === 'x' ? cols : rows;
  const lines = axis === 'x' ? rows : cols;
  if (len < 2 || lines > POSES.length) return false;
  const mid = len % 2 ? (len - 1) / 2 : -1;
  const half = Math.floor(len / 2);
  const at = (line, index) => (axis === 'x' ? ids[line * cols + index] : ids[index * cols + line]);
  for (let line = 0; line < lines; line += 1) {
    const lady = at(line, 0).split('-')[0];
    for (let d = 0; d < half; d += 1) {
      const [poseA, palA] = at(line, d).split('-');
      const [poseB, palB] = at(line, len - 1 - d).split('-');
      if (poseA !== lady || poseB !== lady || palA === palB) return false;
      if (bandOf(palA) !== bandOf(palB) || bandOf(palA) === 'mid') return false;
    }
    if (mid >= 0 && at(line, mid) !== workId(lady, 'blush')) return false;
  }
  return true;
}

export function validChecker(ids, cols, rows) {
  if (!hardOk(ids, cols * rows)) return false;
  const spine = rows >= 3 && rows % 2 === 1 ? (rows - 1) / 2 : -1;
  if (spine >= 0) {
    for (let c = 0; c < cols; c += 1) {
      if (!ids[spine * cols + c].endsWith('-blush')) return false;
    }
  }
  let start = null;
  for (let r = 0; r < rows; r += 1) {
    if (r === spine) continue;
    for (let c = 0; c < cols; c += 1) {
      const band = bandOf(ids[r * cols + c].split('-')[1]);
      if (band === 'mid') continue;
      const expect = (r + c) % 2;
      if (start == null) start = { expect, band };
      else if ((expect === start.expect) !== (band === start.band)) return false;
    }
  }
  return true;
}

export function validSweep(ids, cols, rows) {
  if (!hardOk(ids, cols * rows)) return false;
  return sweepOrient(ids, cols, rows, 'row') || sweepOrient(ids, cols, rows, 'col');
}

function sweepOrient(ids, cols, rows, orient) {
  const lineCount = orient === 'row' ? rows : cols;
  const lineLen = orient === 'row' ? cols : rows;
  if (lineCount > POSES.length || lineLen > VALUE.length) return false;
  const lines = [];
  const ladies = new Set();
  for (let line = 0; line < lineCount; line += 1) {
    const palettes = [];
    let lady = '';
    for (let index = 0; index < lineLen; index += 1) {
      const id = orient === 'row' ? ids[line * cols + index] : ids[index * cols + line];
      const [pose, palette] = id.split('-');
      if (!lady) lady = pose;
      if (pose !== lady) return false;
      palettes.push(palette);
    }
    if (ladies.has(lady)) return false;
    ladies.add(lady);
    lines.push(palettes);
  }
  if (!ordered(lines[0]) && !ordered([...lines[0]].reverse())) {
    const sorted = [...lines[0]].sort((a, b) => VALUE.indexOf(a) - VALUE.indexOf(b));
    const forward = lines[0].join() === sorted.join();
    const reverse = lines[0].join() === [...sorted].reverse().join();
    if (!forward && !reverse) return false;
  }
  const rotate = (row, by) => row.map((_, i) => row[(i + by) % row.length]);
  for (const step of [1, 2]) {
    if (step === 2 && gcd(2, lineLen) !== 1) continue;
    let ok = true;
    for (let line = 1; line < lines.length; line += 1) {
      const turned = rotate(lines[0], line * step);
      if (turned.join() !== lines[line].join()) ok = false;
    }
    if (ok) return true;
  }
  return false;
}

export function validSitter(ids, cols, rows) {
  if (!hardOk(ids, cols * rows)) return false;
  if (rows === 1 || cols === 1) {
    const lady = ids[0].split('-')[0];
    const palettes = ids.slice(0, cols * rows).map((id) => id.split('-')[1]);
    return ids.slice(0, cols * rows).every((id) => id.startsWith(`${lady}-`)) && ordered(palettes);
  }
  return validSpectrum(ids, cols, rows);
}
