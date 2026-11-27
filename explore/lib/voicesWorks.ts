import type { ExploreWork } from '../config/catalog';
import { isWorkReleased } from './release';
import { documentedFps } from './mediaRates';
import {
  BLOCK_CONTRACT,
  BLOCK_PANELS,
  blockManifoldItem,
  blockOpenSeaItem,
  blockPanelRevealed,
  type BlockPanel,
} from '../config/on-the-block';

/** The public face of a panel. Devil, Pendant, and Angel stay the left-to-right order. */
export function voicesPanelLabel(rank: number): string {
  return `Panel ${String(rank + 1).padStart(2, '0')}`;
}

/** One-shot: the next Voices Theatre open should start on All three. */
let voicesSetPending = false;

export function requestVoicesSet() {
  voicesSetPending = true;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('nikx-voices-set'));
  }
}

export function consumeVoicesSet() {
  const pending = voicesSetPending;
  voicesSetPending = false;
  return pending;
}

/** Devil, Pendant, Angel. Left to right, wherever the triptych is shown. */
export function voicesPanelRank(hint: {
  title?: string;
  name?: string;
  id?: string;
  tokenId?: string | number | null;
  contract?: string;
}): number | null {
  const id = hint.id || '';
  if (id === 'one-of-ones-7') return 0;
  if (id === 'one-of-ones-6') return 1;
  if (id === 'one-of-ones-5') return 2;
  const token = hint.tokenId == null ? '' : String(hint.tokenId);
  if (hint.contract && hint.contract.toLowerCase() === BLOCK_CONTRACT) {
    if (token === '7') return 0;
    if (token === '6') return 1;
    if (token === '5') return 2;
  }
  const text = `${hint.title || ''} ${hint.name || ''}`.toLowerCase();
  if (!text.includes('voices')) return null;
  if (text.includes('devil') || /panel\s*0?1\b/.test(text)) return 0;
  if (text.includes('pendant') || /panel\s*0?2\b/.test(text)) return 1;
  if (text.includes('angel') || text.includes('halo') || /panel\s*0?3\b/.test(text)) return 2;
  return null;
}

function panelTitle(panel: BlockPanel): string {
  const n = String(panel.panel).padStart(2, '0');
  return `Voices Of Time | Panel ${n} · ${panel.name}`;
}

/** Minted triptych panels. The chain dump still ends at token 4. */
export function getVoicesWorks(now = Date.now()): ExploreWork[] {
  return BLOCK_PANELS.map((panel): ExploreWork => {
    const open = blockPanelRevealed(panel, now);
    const poster = open ? panel.look : panel.still;
    const tokenId = panel.tokenId ?? undefined;
    return {
      id: `one-of-ones-${panel.tokenId}`,
      seriesId: 'one-of-ones' as const,
      title: panelTitle(panel),
      subtitle: panel.name,
      kind: 'edition' as const,
      coverUrl: poster,
      originCoverUrl: poster,
      motionUrl: open ? panel.thumb : undefined,
      mediaUrl: open ? panel.video : poster,
      mediaUrlHi: open ? panel.video2k : undefined,
      mediaUrlMax: open ? panel.video4k : undefined,
      mediaType: open && panel.video ? ('video' as const) : ('image' as const),
      manifoldUrl: blockManifoldItem(panel.tokenId) || undefined,
      openSeaUrl: blockOpenSeaItem(panel.tokenId) || undefined,
      contractAddress: BLOCK_CONTRACT,
      tokenId,
      tokenIds: tokenId != null ? [tokenId] : undefined,
      tags: ['1/1'],
      blurb: 'Voices Of Time. Three canvases, one painting.',
      sort: 100 + panel.panel,
      editionCount: 1,
      nativeFps: open && panel.video ? documentedFps(panel.video) ?? 24 : undefined,
      nativeSeconds: open && panel.video ? 6 : undefined,
    };
  }).filter((work) => isWorkReleased(work.id, now));
}
