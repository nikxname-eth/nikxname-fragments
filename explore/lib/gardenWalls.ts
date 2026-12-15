export const WALL_LIMIT = 3;

export const PAPER_IDS = [
  'linen',
  'plaster',
  'clay',
  'slate',
  'charcoal',
  'umber',
  'air',
  'klein',
  'wine',
  'lacquer',
  'gallery-green',
] as const;

export type GardenWall = {
  id: string;
  frames: 2 | 3 | 4 | 5;
  workIds: string[];
  wall: string;
  paper: (typeof PAPER_IDS)[number] | null;
  frame: 'dark' | 'med' | 'light' | 'silver' | 'gold' | 'bronze' | 'float';
  hang: number;
};

const WALL_ID = /^[a-z0-9-]{4,40}$/;
const WORK_ID = /^[a-z0-9-]{1,80}$/;

export function canonicalWalls(walls: GardenWall[]): string {
  return JSON.stringify(
    walls.map((w) => ({
      id: w.id,
      frames: w.frames,
      workIds: w.workIds,
      wall: w.wall,
      paper: w.paper,
      frame: w.frame,
      hang: w.hang,
    })),
  );
}

export function gardenWallsMessage(address: string, walls: GardenWall[]): string {
  return `Nikxname garden walls\n${address.toLowerCase()}\n${canonicalWalls(walls)}`;
}

export function parseGardenWalls(
  input: unknown,
  known: Set<string>,
): { ok: true; walls: GardenWall[] } | { ok: false; error: string } {
  if (!Array.isArray(input)) return { ok: false, error: 'invalid' };
  if (input.length > WALL_LIMIT) return { ok: false, error: 'full' };
  const walls: GardenWall[] = [];
  const seen = new Set<string>();
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') return { ok: false, error: 'invalid' };
    const row = raw as Record<string, unknown>;
    const id = String(row.id || '');
    if (!WALL_ID.test(id) || seen.has(id)) return { ok: false, error: 'invalid' };
    seen.add(id);
    const frames = row.frames;
    if (frames !== 2 && frames !== 3 && frames !== 4 && frames !== 5) return { ok: false, error: 'invalid' };
    if (!Array.isArray(row.workIds) || row.workIds.length !== frames) {
      return { ok: false, error: 'invalid' };
    }
    const workIds = row.workIds.map((workId) => String(workId));
    if (workIds.some((workId) => !WORK_ID.test(workId) || !known.has(workId))) {
      return { ok: false, error: 'unknown_work' };
    }
    const wall = String(row.wall || '').toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(wall)) return { ok: false, error: 'invalid' };
    const paperRaw = row.paper == null || row.paper === '' ? null : String(row.paper);
    if (paperRaw && !PAPER_IDS.includes(paperRaw as (typeof PAPER_IDS)[number])) {
      return { ok: false, error: 'invalid' };
    }
    const paper = paperRaw as GardenWall['paper'];
    const frame = row.frame;
    if (frame !== 'dark' && frame !== 'med' && frame !== 'light' && frame !== 'silver' && frame !== 'gold' && frame !== 'bronze' && frame !== 'float') {
      return { ok: false, error: 'invalid' };
    }
    const hang = Math.round(Number(row.hang) * 100) / 100;
    if (!Number.isFinite(hang) || hang < 0 || hang > 1) return { ok: false, error: 'invalid' };
    walls.push({ id, frames, workIds, wall, paper, frame, hang });
  }
  return { ok: true, walls };
}
