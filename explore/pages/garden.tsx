import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Head from 'next/head';
import { motion, AnimatePresence } from 'framer-motion';
import { type ExploreWork } from '../config/catalog';
import { collectorFor, isAtelierAdmin, type CollectorProfile } from '../lib/collectors';
import { editionIdentity } from '../lib/editionIdentity';
import { useAfterglowUnlocked, useReleaseTick } from '../lib/afterglowLock';
import { asTheatreWork, exploreCatalogue, matchWork, type GardenToken } from '../lib/gardenWorks';
import { isPrintEligible, isPrintRoomWallet } from '../lib/printRoom';
import { WorkStage } from '../components/WorkStage';
import { ArrangeWall, paperStyle, WALL_PAPERS, type KeptWallDraft } from '../components/ArrangeWall';
import { CatalogueBook } from '../components/CatalogueBook';
import { LookBook } from '../components/LookBook';
import { LookingPair } from '../components/LookingPair';
import { QrFrame } from '../components/QrFrame';
import { CanvasLook } from '../components/CanvasLook';
import { catalogueThumbUrl, observeStillUrl } from '../lib/mediaUrl';
import {
  gardenWallsMessage,
  parseGardenWalls,
  WALL_LIMIT,
  type GardenWall,
} from '../lib/gardenWalls';
import { layoutFor, readWallLayouts } from '../lib/hang-layouts';
import { CollectorFold } from '../components/CollectorFold';
import { WinnerAcquisition } from '../components/WinnerAcquisition';
import { GardenNameField } from '../components/GardenNameField';
import { gardenNameKeptNote } from '../lib/gardenName';
import { BLOCK_CONTRACT, BLOCK_WINNER } from '../config/on-the-block';
import { getVoicesWorks, voicesPanelLabel, voicesPanelRank } from '../lib/voicesWorks';
import { ThemeGlyph } from '../components/Marks';
import { SiteBanner } from '../components/SiteBanner';
import { imageAlt } from '../lib/content';

type Bed = { seriesId: string; label: string; tokens: GardenToken[] };

type GardenPayload = {
  ok: boolean;
  wallet?: string;
  source?: string;
  total?: number;
  beds?: Bed[];
  error?: string;
};

function shortAddr(a: string) {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

function walletFromPath(path: string): string | null {
  const m = path.split('?')[0].match(/\/garden\/(0x[a-fA-F0-9]{40})\/?$/i);
  return m ? m[1].toLowerCase() : null;
}

function gardenSlugFromPath(path: string): string | null {
  const match = path.split('?')[0].match(/^\/garden\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/i);
  if (!match) return null;
  const slug = match[1].toLowerCase();
  if (slug === 'walls' || /^0x[a-f0-9]{40}$/.test(slug)) return null;
  return slug;
}

function gardenShareUrl(address: string, slug = '') {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://explore.nikxart.xyz';
  if (slug) return `${origin}/garden/${slug}`;
  return `${origin}/garden/${address.toLowerCase()}`;
}

type GardenInstallEvent = Event & { prompt: () => Promise<void> };

type CarryMode = 'qr' | 'android' | 'ios' | 'wallet-android' | 'wallet-ios' | 'menu';

function isStandaloneNow(): boolean {
  try {
    const nav = navigator as Navigator & { standalone?: boolean };
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      nav.standalone === true
    );
  } catch {
    return false;
  }
}

function readAppHome(): string | null {
  try {
    const value = localStorage.getItem('ex-garden-app-home');
    return value && /^0x[a-f0-9]{40}$/.test(value) ? value : null;
  } catch {
    return null;
  }
}

function readCarryMode(): CarryMode {
  const ua = navigator.userAgent || '';
  const ios = /iPhone|iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  const mobile = ios || android || /Mobile/i.test(ua);
  const desktop =
    window.matchMedia('(hover: hover) and (pointer: fine)').matches && window.innerWidth >= 900;
  if (desktop) return 'qr';
  const eth = Boolean((window as unknown as { ethereum?: unknown }).ethereum);
  if (mobile && eth) return android ? 'wallet-android' : 'wallet-ios';
  if (ios) return 'ios';
  if (android) return 'android';
  return 'menu';
}

function GardenCarry({
  g,
  installEvent,
  onDismiss,
}: {
  g: string;
  installEvent: GardenInstallEvent | null;
  onDismiss: () => void;
}) {
  const [mode, setMode] = useState<CarryMode | null>(null);
  const [origin, setOrigin] = useState('');

  useEffect(() => {
    const read = () => setMode(readCarryMode());
    read();
    setOrigin(window.location.origin);
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    mq.addEventListener('change', read);
    window.addEventListener('resize', read);
    return () => {
      mq.removeEventListener('change', read);
      window.removeEventListener('resize', read);
    };
  }, []);

  if (!mode || !origin) return null;

  const hit = {
    minHeight: 44,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
  } as const;
  const menuLine =
    'Keep it on your home screen.. open your browser menu, then Install app or Add to Home screen.';

  return (
    <div className="ex-garden-carry">
      <p className="ex-garden-share-kicker">Carry your Garden with you</p>
      {mode === 'qr' ? (
        <>
          <p className="ex-garden-share-lead">
            Scan with your phone.. your Garden opens there, ready to keep on your home screen.
          </p>
          <QrFrame text={`${origin}/garden/${g}?app=1`} size={148} label="Garden on your home screen" />
        </>
      ) : null}
      {mode === 'wallet-android' ? (
        <a
          className="ex-garden-share-copy"
          style={hit}
          href={`intent://explore.nikxart.xyz/garden/${g}?app=1#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(`https://explore.nikxart.xyz/garden/${g}?app=1`)};end`}
        >
          Open in Chrome to keep it
        </a>
      ) : null}
      {mode === 'wallet-ios' ? (
        <p className="ex-garden-share-note" style={{ minHeight: 44 }}>
          Open your Garden in Safari to keep it on your home screen.
        </p>
      ) : null}
      {mode === 'ios' ? (
        <p className="ex-garden-share-note" style={{ minHeight: 44 }}>
          Keep it on your home screen.. tap Share, then Add to Home Screen.
        </p>
      ) : null}
      {mode === 'android' ? (
        <div style={{ display: 'grid' }}>
          <p
            className="ex-garden-share-note"
            aria-hidden={installEvent ? true : undefined}
            style={{ gridArea: '1 / 1', minHeight: 44, visibility: installEvent ? 'hidden' : 'visible' }}
          >
            {menuLine}
          </p>
          {installEvent ? (
            <button
              type="button"
              className="ex-garden-share-copy"
              style={{ ...hit, gridArea: '1 / 1', justifySelf: 'center' }}
              onClick={() => {
                try {
                  void installEvent.prompt();
                } catch {
                  /* quiet */
                }
              }}
            >
              Keep on home screen
            </button>
          ) : null}
        </div>
      ) : null}
      {mode === 'menu' ? (
        <p className="ex-garden-share-note" style={{ minHeight: 44 }}>
          {menuLine}
        </p>
      ) : null}
      <a
        className="ex-garden-share-note"
        href="#carry"
        style={hit}
        onClick={(event) => {
          event.preventDefault();
          onDismiss();
        }}
      >
        not now
      </a>
    </div>
  );
}

function wallWorks(wall: GardenWall, catalog: ExploreWork[]): ExploreWork[] | null {
  const works = wall.workIds.map((id) => catalog.find((work) => work.id === id) ?? null);
  return works.every((work): work is ExploreWork => Boolean(work)) ? works : null;
}

function reorderWalls(list: GardenWall[], from: number, to: number): GardenWall[] {
  if (from === to || from < 0 || to < 0) return list;
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function bedOrderKey(wallet: string) {
  return `ex-garden-beds-order:${wallet.toLowerCase()}`;
}

function readBedOrder(wallet: string): string[] {
  try {
    const raw = window.localStorage.getItem(bedOrderKey(wallet));
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.map(String);
  } catch {
    return [];
  }
}

function writeBedOrder(wallet: string, ids: string[]) {
  try {
    window.localStorage.setItem(bedOrderKey(wallet), JSON.stringify(ids));
  } catch {
    /* keep the in-memory order */
  }
}

function applyBedOrder(beds: Bed[], order: string[]): Bed[] {
  if (!order.length) return beds;
  const byId = new Map(beds.map((bed) => [bed.seriesId, bed]));
  const seen = new Set<string>();
  const next: Bed[] = [];
  for (const id of order) {
    const bed = byId.get(id);
    if (!bed || seen.has(id)) continue;
    seen.add(id);
    next.push(bed);
  }
  for (const bed of beds) {
    if (!seen.has(bed.seriesId)) next.push(bed);
  }
  return next;
}

function moveSeries(ids: string[], id: string, dir: -1 | 1): string[] | null {
  const from = ids.indexOf(id);
  const to = from + dir;
  if (from < 0 || to < 0 || to >= ids.length) return null;
  const next = ids.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function keptHangLabel(wall: GardenWall, stored: Record<string, string>): string {
  const id = stored[wall.id];
  if (id) {
    const layout = layoutFor(id);
    if (layout.id === id && layout.count === wall.frames) return layout.label;
  }
  if (wall.frames === 5) return 'Pentaptych';
  if (wall.frames === 4) return 'Quadriptych';
  if (wall.frames === 3) return 'Triptych';
  return 'Diptych';
}

function KeptWalls({
  walls,
  catalog,
  viewOnly,
  onOpen,
  onRemove,
  onReorder,
}: {
  walls: GardenWall[];
  catalog: ExploreWork[];
  viewOnly: boolean;
  onOpen: (wall: GardenWall) => void;
  onRemove: (id: string) => void;
  onReorder?: (next: GardenWall[]) => Promise<void>;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const orderRef = useRef(walls);
  const originRef = useRef(walls);
  const startRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const movedRef = useRef(false);
  const suppressClick = useRef(false);
  const [order, setOrder] = useState(walls);
  const [dragId, setDragId] = useState<string | null>(null);
  const [storedLayouts, setStoredLayouts] = useState<Record<string, string>>({});
  useEffect(() => {
    setStoredLayouts(readWallLayouts());
  }, [walls]);
  const [source, setSource] = useState(walls);
  const sortable = !viewOnly && Boolean(onReorder) && walls.length > 1;

  if (walls !== source && !startRef.current) {
    setSource(walls);
    setOrder(walls);
    orderRef.current = walls;
  }

  const paint = (next: GardenWall[]) => {
    orderRef.current = next;
    setOrder(next);
  };

  const indexAt = (x: number, y: number) => {
    const cards = rowRef.current?.querySelectorAll<HTMLElement>('[data-wall]') ?? [];
    let best = 0;
    let bestDist = Infinity;
    cards.forEach((el, index) => {
      const rect = el.getBoundingClientRect();
      const dx = x - (rect.left + rect.width / 2);
      const dy = y - (rect.top + rect.height / 2);
      const dist = dx * dx + dy * dy;
      if (dist < bestDist) {
        bestDist = dist;
        best = index;
      }
    });
    return best;
  };

  if (!walls.length) return null;
  return (
    <section className="ex-garden-walls" aria-label="Kept walls">
      <p className="ex-garden-walls-kicker">Kept</p>
      <div className="ex-garden-walls-row" ref={rowRef}>
        {order.map((wall) => {
          const works = wallWorks(wall, catalog);
          const paper = wall.paper ? WALL_PAPERS.find((item) => item.id === wall.paper) : null;
          return (
            <article
              key={wall.id}
              data-wall={wall.id}
              className={`ex-garden-wall${sortable ? ' is-sortable' : ''}${dragId === wall.id ? ' is-dragging' : ''}`}
              onPointerDown={(event) => {
                if ((event.target as HTMLElement).closest('.ex-garden-wall-remove')) return;
                if (event.button !== 0) return;
                startRef.current = { id: wall.id, x: event.clientX, y: event.clientY };
                originRef.current = orderRef.current;
                movedRef.current = false;
              }}
              onPointerMove={(event) => {
                const start = startRef.current;
                if (!sortable || !start || start.id !== wall.id) return;
                const dx = event.clientX - start.x;
                const dy = event.clientY - start.y;
                if (!movedRef.current && dx * dx + dy * dy < 64) return;
                if (!movedRef.current) {
                  movedRef.current = true;
                  event.currentTarget.setPointerCapture(event.pointerId);
                }
                setDragId(start.id);
                const from = orderRef.current.findIndex((item) => item.id === start.id);
                const to = indexAt(event.clientX, event.clientY);
                const next = reorderWalls(orderRef.current, from, to);
                if (next !== orderRef.current) paint(next);
              }}
              onPointerUp={() => {
                const start = startRef.current;
                const dragged = movedRef.current;
                startRef.current = null;
                setDragId(null);
                if (!start || start.id !== wall.id) return;
                if (!dragged) {
                  if (works) onOpen(wall);
                  suppressClick.current = true;
                  return;
                }
                suppressClick.current = true;
                if (!onReorder) return;
                const next = orderRef.current;
                const same = next.every((item, index) => item.id === originRef.current[index]?.id);
                if (same) return;
                void onReorder(next).catch(() => paint(originRef.current));
              }}
              onPointerCancel={() => {
                startRef.current = null;
                setDragId(null);
                if (movedRef.current) paint(originRef.current);
              }}
            >
              <button
                type="button"
                className="ex-garden-wall-open"
                onClick={() => {
                  if (suppressClick.current) {
                    suppressClick.current = false;
                    return;
                  }
                  if (works) onOpen(wall);
                }}
                disabled={!works}
              >
                <span
                  className="ex-garden-wall-banner"
                  style={{
                    ...(paper ? paperStyle(paper) : { background: wall.wall }),
                    ['--n' as string]: String(wall.frames),
                  }}
                >
                  {works ? (
                    works.map((work) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={work.id}
                        src={catalogueThumbUrl(work.coverUrl, 900) || work.coverUrl}
                        alt=""
                        draggable={false}
                      />
                    ))
                  ) : (
                    <span className="ex-garden-wall-missing">This wall could not be opened.</span>
                  )}
                </span>
                <span className="ex-garden-wall-label">{keptHangLabel(wall, storedLayouts)}</span>
              </button>
              {!viewOnly ? (
                <button
                  type="button"
                  className="ex-garden-wall-remove"
                  onClick={() => onRemove(wall.id)}
                >
                  Remove
                </button>
              ) : null}
            </article>
          );
        })}
      </div>
      {sortable ? <p className="ex-garden-walls-hint">Click a wall to open it. Drag to arrange them.</p> : null}
    </section>
  );
}

export default function GardenPage() {
  const [dark, setDark] = useState(true);
  const [viewWallet, setViewWallet] = useState<string | null>(null);
  const [linkMiss, setLinkMiss] = useState(false);
  const [wallet, setWallet] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'loading' | 'ready' | 'empty' | 'error'>(
    'idle',
  );
  const [note, setNote] = useState('');
  const [payload, setPayload] = useState<GardenPayload | null>(null);
  const [selected, setSelected] = useState<ExploreWork | null>(null);
  const [arrangeOpen, setArrangeOpen] = useState(false);
  const [eggOpen, setEggOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showTop, setShowTop] = useState(false);
  const [bookMode, setBookMode] = useState<null | 'book' | 'offers'>(null);
  const [lookOpen, setLookOpen] = useState(false);
  const [observeOpen, setObserveOpen] = useState(false);
  const [observeWork, setObserveWork] = useState<ExploreWork | null>(null);
  const [observeOff, setObserveOff] = useState<string[]>([]);
  const [hangSeed, setHangSeed] = useState<ExploreWork | ExploreWork[] | null>(null);
  const [keptWalls, setKeptWalls] = useState<GardenWall[]>([]);
  const [openWall, setOpenWall] = useState<GardenWall | null>(null);
  const [collapsedBeds, setCollapsedBeds] = useState<string[]>([]);
  const [bedOrder, setBedOrder] = useState<string[]>([]);
  const [reordering, setReordering] = useState(false);
  const [dragBed, setDragBed] = useState<string | null>(null);
  const reorderOn = useRef(false);
  const bedDrag = useRef<{ id: string; pointer: number; y: number; moved: boolean } | null>(null);
  const bedOrderLive = useRef<string[]>([]);
  const afterglowOpen = useAfterglowUnlocked();
  const releaseTick = useReleaseTick();
  const catalog = useMemo(() => exploreCatalogue(), [afterglowOpen, releaseTick]);
  const viewOnly = Boolean(viewWallet) || linkMiss;
  const gardenWallet = viewWallet || wallet;
  const isWinner =
    !viewOnly && !!gardenWallet && gardenWallet.toLowerCase() === BLOCK_WINNER;
  const inGarden = status === 'ready' || status === 'empty';
  const [bookProfile, setBookProfile] = useState<CollectorProfile | null>(null);
  const [gardenName, setGardenName] = useState('');
  const [gardenLink, setGardenLink] = useState('');
  const [keptNote, setKeptNote] = useState('');
  const [appMode, setAppMode] = useState(false);
  const [uiReady, setUiReady] = useState(false);
  const [installEvent, setInstallEvent] = useState<GardenInstallEvent | null>(null);
  const [appInstalled, setAppInstalled] = useState(false);
  const [carryState, setCarryState] = useState<{ g: string; off: boolean; visit: boolean } | null>(null);
  const nameEpoch = useRef(0);
  const [nameOpen, setNameOpen] = useState(false);
  const [homeId, setHomeId] = useState<string | null>(null);
  const curator = bookProfile ?? collectorFor(gardenWallet);
  const gateKicker = gardenName.trim()
    ? gardenName.trim()
    : viewOnly
      ? curator?.kicker ?? 'A private garden'
      : curator?.kicker ?? 'Collector sanctuary';

  const onEggClick = useCallback(() => {
    setEggOpen(true);
  }, []);

  const loadGarden = useCallback(async (address: string, quiet = false) => {
    if (!quiet) {
      setStatus('loading');
      setNote('Walking the beds…');
    }
    try {
      const res = await fetch(`/api/garden?wallet=${encodeURIComponent(address)}`);
      const data = (await res.json()) as GardenPayload;
      if (!data.ok) {
        if (!quiet) {
          setStatus('error');
          setNote('The garden could not be read just now. Try again in a moment.');
        }
        return;
      }
      setPayload(data);
      setStatus((data.total || 0) > 0 ? 'ready' : 'empty');
      if (!quiet) setNote('');
    } catch {
      if (!quiet) {
        setStatus('error');
        setNote('The garden could not be reached.');
      }
    }
  }, []);

  const connect = async () => {
    const eth = (window as unknown as { ethereum?: { request: (a: { method: string }) => Promise<string[]> } })
      .ethereum;
    if (!eth) {
      setStatus('error');
      setNote('Open this page in a wallet browser, or install a browser wallet to enter.');
      return;
    }
    setStatus('connecting');
    try {
      const accounts = await eth.request({ method: 'eth_requestAccounts' });
      const next = accounts?.[0]?.toLowerCase();
      if (!next) throw new Error('no account');
      setWallet(next);
      await loadGarden(next);
    } catch {
      setStatus('idle');
      setNote('Connection was cancelled.');
    }
  };

  useEffect(() => {
    const fromPath = walletFromPath(window.location.pathname);
    if (fromPath) {
      setViewWallet(fromPath);
      void loadGarden(fromPath);
      return;
    }
    const slug = gardenSlugFromPath(window.location.pathname);
    if (slug) {
      setStatus('loading');
      setNote('Walking the beds…');
      const savedHome = isStandaloneNow() ? readAppHome() : null;
      void fetch(`/api/garden-name?slug=${encodeURIComponent(slug)}`)
        .then((res) => res.json())
        .then((data: { ok?: boolean; wallet?: string; name?: string; slug?: string }) => {
          const owner = data.wallet?.toLowerCase();
          if (!data.ok || !owner || (savedHome && savedHome !== owner)) {
            if (savedHome) {
              setViewWallet(savedHome);
              void loadGarden(savedHome);
              return;
            }
            setLinkMiss(true);
            setStatus('error');
            setNote('No garden is kept at this link.');
            return;
          }
          setGardenName(data.name || '');
          setGardenLink(data.slug || slug);
          setViewWallet(owner);
          void loadGarden(owner);
        })
        .catch(() => {
          if (savedHome) {
            setViewWallet(savedHome);
            void loadGarden(savedHome);
            return;
          }
          setLinkMiss(true);
          setStatus('error');
          setNote('No garden is kept at this link.');
        });
      return;
    }
    const eth = (window as unknown as { ethereum?: { request: (a: { method: string }) => Promise<string[]> } })
      .ethereum;
    if (!eth) return;
    void eth.request({ method: 'eth_accounts' }).then((accs) => {
      const a = accs?.[0]?.toLowerCase();
      if (a) {
        setWallet(a);
        void loadGarden(a);
      }
    });
  }, [loadGarden]);

  const gardenG = gardenLink.trim().toLowerCase() || (gardenWallet ? gardenWallet.toLowerCase() : '');
  const ownerHere =
    !!wallet && !viewOnly && !!gardenWallet && wallet.toLowerCase() === gardenWallet.toLowerCase();
  const printRequest = useMemo(() => {
    if (!ownerHere || !wallet || !isPrintRoomWallet(wallet) || !selected?.contractAddress || selected.tokenId == null) {
      return undefined;
    }
    const contract = selected.contractAddress.toLowerCase();
    const tokenId = String(selected.tokenId);
    const held = (payload?.beds || []).some((bed) =>
      bed.tokens.some((token) => {
        if (token.contract.toLowerCase() !== contract) return false;
        try {
          return BigInt(token.tokenId) === BigInt(tokenId);
        } catch {
          return false;
        }
      }),
    );
    if (!held || !isPrintEligible(contract, tokenId)) return undefined;
    return { address: wallet.toLowerCase(), contract, tokenId };
  }, [ownerHere, wallet, selected, payload]);
  const carryForG = carryState && carryState.g === gardenG ? carryState : null;
  const carryEligible =
    uiReady && !!gardenG && !!carryForG && !appMode && !carryForG.off && (ownerHere || carryForG.visit);

  useEffect(() => {
    setAppMode(isStandaloneNow());
    setUiReady(true);
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as GardenInstallEvent);
    };
    const onInstalled = () => setAppInstalled(true);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  useEffect(() => {
    if (!appMode) return;
    if (status !== 'ready' && status !== 'empty') return;
    if (!gardenWallet) return;
    try {
      localStorage.setItem('ex-garden-app-home', gardenWallet.toLowerCase());
    } catch {
      /* storage blocked */
    }
  }, [appMode, status, gardenWallet]);

  useEffect(() => {
    if (!uiReady || !gardenG) return;
    let off = false;
    let visit = false;
    try {
      off = localStorage.getItem(`ex-garden-carry-dismissed:${gardenG}`) === '1';
    } catch {
      off = false;
    }
    try {
      const queried = new URLSearchParams(window.location.search).get('app') === '1';
      if (queried) sessionStorage.setItem(`ex-garden-app-visit:${gardenG}`, '1');
      visit = queried || sessionStorage.getItem(`ex-garden-app-visit:${gardenG}`) === '1';
    } catch {
      visit = new URLSearchParams(window.location.search).get('app') === '1';
    }
    setCarryState({ g: gardenG, off, visit });
  }, [uiReady, gardenG]);

  useEffect(() => {
    if (!carryEligible) return;
    if (!('serviceWorker' in navigator)) return;
    let gone = false;
    const register = () => {
      if (gone) return;
      try {
        void navigator.serviceWorker
          .register('/garden-sw.js', { scope: '/garden/', updateViaCache: 'none' })
          .catch(() => {});
      } catch {
        /* quiet */
      }
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register);
    return () => {
      gone = true;
      window.removeEventListener('load', register);
    };
  }, [carryEligible]);

  const dismissCarry = () => {
    if (!gardenG) return;
    setCarryState({ g: gardenG, off: true, visit: carryForG?.visit ?? false });
    try {
      localStorage.setItem(`ex-garden-carry-dismissed:${gardenG}`, '1');
    } catch {
      /* storage blocked */
    }
  };

  const revealedGarden = useRef(false);
  useEffect(() => {
    if (!afterglowOpen || !gardenWallet || revealedGarden.current) return;
    revealedGarden.current = true;
    const delay = Math.floor(Math.random() * 20_000);
    const id = window.setTimeout(() => {
      void loadGarden(gardenWallet, true);
    }, delay);
    return () => window.clearTimeout(id);
  }, [afterglowOpen, gardenWallet, loadGarden]);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('home');
    if (id) setHomeId(id);
  }, []);

  useEffect(() => {
    if (!gardenWallet) {
      setGardenName('');
      setGardenLink('');
      return;
    }
    let cancelled = false;
    const epoch = nameEpoch.current;
    void fetch(`/api/garden-name?wallet=${encodeURIComponent(gardenWallet)}`)
      .then((res) => res.json())
      .then((data: { name?: string; slug?: string }) => {
        if (cancelled || epoch !== nameEpoch.current) return;
        setGardenName(data.name || '');
        setGardenLink(data.slug || '');
      })
      .catch(() => {
        if (!cancelled && epoch === nameEpoch.current) {
          setGardenName('');
          setGardenLink('');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [gardenWallet]);

  useEffect(() => {
    if (!gardenWallet) {
      setBookProfile(null);
      return;
    }
    let cancelled = false;
    void fetch(`/api/collectors?wallet=${encodeURIComponent(gardenWallet)}`)
      .then((r) => r.json())
      .then((d: { profile?: CollectorProfile | null }) => {
        if (!cancelled) setBookProfile(d.profile ?? collectorFor(gardenWallet));
      })
      .catch(() => {
        if (!cancelled) setBookProfile(collectorFor(gardenWallet));
      });
    return () => {
      cancelled = true;
    };
  }, [gardenWallet]);

  useEffect(() => {
    if (!gardenWallet) {
      setKeptWalls([]);
      return;
    }
    let cancelled = false;
    void fetch(`/api/garden-walls?wallet=${encodeURIComponent(gardenWallet)}`)
      .then((res) => res.json())
      .then((data: { ok?: boolean; walls?: GardenWall[] }) => {
        if (!cancelled && data.ok && Array.isArray(data.walls)) setKeptWalls(data.walls);
      })
      .catch(() => {
        if (!cancelled) setKeptWalls([]);
      });
    return () => {
      cancelled = true;
    };
  }, [gardenWallet]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem('ex-garden-beds-collapsed');
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      if (Array.isArray(parsed)) setCollapsedBeds(parsed.map(String));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (viewOnly || !wallet) return;
    setBedOrder(readBedOrder(wallet));
  }, [viewOnly, wallet]);

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 480);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (viewOnly || !wallet || (status !== 'ready' && status !== 'empty')) return;
    const tick = () => {
      if (document.visibilityState === 'hidden') return;
      void loadGarden(wallet, true);
    };
    const id = window.setInterval(tick, 20_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void loadGarden(wallet, true);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [wallet, status, loadGarden, viewOnly]);

  const signWalls = useCallback(async (address: string, walls: GardenWall[]) => {
    const eth = (
      window as unknown as {
        ethereum?: { request: (a: { method: string; params: string[] }) => Promise<string> };
      }
    ).ethereum;
    if (!eth) throw new Error('Open this page in a wallet browser to keep a wall.');
    const message = gardenWallsMessage(address, walls);
    const hex =
      '0x' +
      Array.from(new TextEncoder().encode(message))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    try {
      return String(await eth.request({ method: 'personal_sign', params: [hex, address] }));
    } catch {
      throw new Error('The signature was cancelled.');
    }
  }, []);

  const writeWalls = useCallback(
    async (next: GardenWall[]) => {
      if (!wallet) throw new Error('Enter with your wallet to keep a wall.');
      const known = new Set(catalog.map((work) => work.id));
      const parsed = parseGardenWalls(next, known);
      if (!parsed.ok) {
        throw new Error(
          parsed.error === 'full'
            ? 'Three walls are already kept. Remove one to keep this.'
            : parsed.error === 'unknown_work'
              ? 'Only works from the catalogue can be kept.'
              : 'This wall could not be kept.',
        );
      }
      const signature = await signWalls(wallet, parsed.walls);
      const res = await fetch('/api/garden-walls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: wallet, signature, walls: parsed.walls }),
      });
      const data = (await res.json()) as { ok?: boolean; walls?: GardenWall[]; error?: string };
      if (!data.ok || !data.walls) {
        throw new Error(
          data.error === 'full'
            ? 'Three walls are already kept. Remove one to keep this.'
            : 'This wall could not be kept.',
        );
      }
      setKeptWalls(data.walls);
      return data.walls;
    },
    [wallet, catalog, signWalls],
  );

  const keepWall = useCallback(
    async (draft: KeptWallDraft) => {
      const id =
        draft.id ??
        `w${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      const nextWall: GardenWall = {
        id,
        frames: draft.frames,
        workIds: draft.workIds,
        wall: draft.wall,
        paper: draft.paper,
        frame: draft.frame,
        hang: draft.hang,
      };
      const exists = keptWalls.some((wall) => wall.id === id);
      if (!exists && keptWalls.length >= WALL_LIMIT) {
        throw new Error('Three walls are already kept. Remove one to keep this.');
      }
      const next = exists
        ? keptWalls.map((wall) => (wall.id === id ? nextWall : wall))
        : [...keptWalls, nextWall];
      await writeWalls(next);
      setOpenWall(nextWall);
      return exists ? 'Updated on your garden.' : 'Kept on your garden.';
    },
    [keptWalls, writeWalls],
  );

  const arrangeKept = useCallback(
    async (next: GardenWall[]) => {
      try {
        await writeWalls(next);
      } catch (err) {
        const message = err instanceof Error ? err.message : '';
        setNote(
          message === 'The signature was cancelled.'
            ? 'The order was not kept.'
            : message || 'The order could not be kept.',
        );
        throw err;
      }
    },
    [writeWalls],
  );

  const removeWall = useCallback(
    async (id: string) => {
      try {
        await writeWalls(keptWalls.filter((wall) => wall.id !== id));
        if (openWall?.id === id) {
          setOpenWall(null);
          setArrangeOpen(false);
        }
      } catch (err) {
        if (err instanceof Error && err.message !== 'Open this page in a wallet browser to keep a wall.') {
          setNote(err.message);
        }
      }
    },
    [keptWalls, openWall, writeWalls],
  );

  const recall = useMemo(() => {
    if (!openWall) return null;
    const works = wallWorks(openWall, catalog);
    return works ? { ...openWall, works } : null;
  }, [openWall, catalog]);

  const openKept = useCallback((wall: GardenWall) => {
    setHangSeed(null);
    setOpenWall(wall);
    setArrangeOpen(true);
    setObserveOpen(false);
  }, []);

  const copyGardenLink = useCallback(async () => {
    if (!gardenWallet) return;
    const url = gardenShareUrl(gardenWallet, gardenLink);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const el = document.createElement('textarea');
      el.value = url;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.left = '-9999px';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      el.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }, [gardenWallet, gardenLink]);

  const displayBeds = useMemo(() => {
    const beds = (payload?.beds || []).map((bed) => {
      const map = new Map<string, GardenToken>();
      for (const t of bed.tokens) {
        const matched = matchWork(t, catalog);
        const key = matched
          ? matched.kind === 'fragment' && matched.pieceNumber != null
            ? `fragment-${matched.pieceNumber}`
            : matched.id
          : editionIdentity(t.name, bed.seriesId).key;
        const qty = t.quantity || 1;
        const existing = map.get(key);
        const label = matched?.title || editionIdentity(t.name, bed.seriesId).label;
        if (!existing) {
          map.set(key, { ...t, name: label, quantity: qty });
          continue;
        }
        const keep = Number(t.tokenId) < Number(existing.tokenId) ? t : existing;
        map.set(key, {
          ...keep,
          name: label,
          quantity: existing.quantity + qty,
        });
      }
      return { ...bed, tokens: [...map.values()] };
    });
    let next = beds;
    if (isWinner) {
      const voiceIds = new Set(['5', '6', '7']);
      next = beds
        .map((bed) => ({
          ...bed,
          tokens: bed.tokens.filter(
            (t) => !(t.contract.toLowerCase() === BLOCK_CONTRACT && voiceIds.has(String(t.tokenId))),
          ),
        }))
        .filter((bed) => bed.tokens.length > 0);
    }
    if (viewOnly) return next;
    return applyBedOrder(next, bedOrder);
  }, [payload, catalog, isWinner, viewOnly, bedOrder]);

  const shownBedIds = () => displayBeds.map((bed) => bed.seriesId);

  const focusBed = (id: string, which: 'row' | 'up' | 'down') => {
    requestAnimationFrame(() => {
      const row = document.querySelector<HTMLElement>(`[data-bed="${id}"]`);
      if (!row) return;
      const button =
        which === 'row' ? null : row.querySelector<HTMLButtonElement>(which === 'up' ? '.is-up' : '.is-down');
      if (button && !button.disabled) button.focus();
      else row.focus();
    });
  };

  const settleBeds = (ids: string[]) => {
    bedOrderLive.current = ids;
    setBedOrder(ids);
    if (!viewOnly && wallet) writeBedOrder(wallet, ids);
  };

  const shiftBed = (id: string, dir: -1 | 1, focus: 'row' | 'up' | 'down') => {
    const next = moveSeries(shownBedIds(), id, dir);
    if (!next) return;
    settleBeds(next);
    focusBed(id, focus);
  };

  const bedIndexAt = (y: number) => {
    const cards = document.querySelectorAll<HTMLElement>('.ex-garden-grounds [data-bed]');
    let best = 0;
    let bestDist = Infinity;
    cards.forEach((el, index) => {
      const rect = el.getBoundingClientRect();
      const dist = Math.abs(y - (rect.top + rect.height / 2));
      if (dist < bestDist) {
        bestDist = dist;
        best = index;
      }
    });
    return best;
  };

  useEffect(() => {
    if (!reordering) return;
    const move = (event: PointerEvent) => {
      const start = bedDrag.current;
      if (!start || event.pointerId !== start.pointer) return;
      if (!start.moved && Math.abs(event.clientY - start.y) < 8) return;
      if (!start.moved) {
        start.moved = true;
        setDragBed(start.id);
      }
      const ids = bedOrderLive.current;
      const from = ids.indexOf(start.id);
      const to = bedIndexAt(event.clientY);
      if (from < 0 || to === from || to < 0 || to >= ids.length) return;
      const next = ids.slice();
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      bedOrderLive.current = next;
      setBedOrder(next);
    };
    const end = (event: PointerEvent) => {
      const start = bedDrag.current;
      if (!start || event.pointerId !== start.pointer) return;
      const moved = start.moved;
      bedDrag.current = null;
      setDragBed(null);
      if (moved && !viewOnly && wallet) writeBedOrder(wallet, bedOrderLive.current);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
  }, [reordering, viewOnly, wallet]);

  const toggleReorder = () => {
    if (reorderOn.current) {
      reorderOn.current = false;
      setReordering(false);
      setDragBed(null);
      bedDrag.current = null;
      if (!viewOnly && wallet) writeBedOrder(wallet, displayBeds.map((bed) => bed.seriesId));
      return;
    }
    reorderOn.current = true;
    bedOrderLive.current = displayBeds.map((bed) => bed.seriesId);
    setReordering(true);
  };

  const ownedWorks = useMemo(
    () => displayBeds.flatMap((b) => b.tokens.map((t) => asTheatreWork(t, catalog))),
    [displayBeds, catalog],
  );
  const homePiece = useMemo(() => {
    if (!homeId) return null;
    for (const bed of displayBeds) {
      for (const token of bed.tokens) {
        const work = asTheatreWork(token, catalog);
        const hold = `${bed.seriesId}-${token.tokenId}`;
        if (homeId === work.id || homeId === hold) return { seriesId: bed.seriesId, work };
      }
    }
    return null;
  }, [homeId, displayBeds, catalog]);

  useEffect(() => {
    if (!homeId || !wallet || viewOnly || homePiece) return;
    let tries = 0;
    const id = window.setInterval(() => {
      tries += 1;
      if (tries > 8) {
        window.clearInterval(id);
        return;
      }
      void loadGarden(wallet, true);
    }, 5000);
    return () => window.clearInterval(id);
  }, [homeId, wallet, viewOnly, homePiece, loadGarden]);

  useEffect(() => {
    if (!homePiece) return;
    setCollapsedBeds((prev) => prev.filter((id) => id !== homePiece.seriesId));
    const node = document.querySelector(`[data-piece="${homePiece.work.id}"]`);
    window.setTimeout(() => node?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 240);
  }, [homePiece]);
  const atelierWorks = useMemo(() => {
    if (!isWinner) return ownedWorks;
    const voices = getVoicesWorks();
    const held = new Set(ownedWorks.map((w) => w.id));
    return [...voices.filter((w) => !held.has(w.id)), ...ownedWorks];
  }, [isWinner, ownedWorks]);
  const ownedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const bed of payload?.beds || []) {
      for (const t of bed.tokens || []) ids.add(`${bed.seriesId}-${t.tokenId}`);
    }
    for (const w of ownedWorks) {
      ids.add(w.id);
      if (w.tokenId != null) ids.add(`${w.seriesId}-${w.tokenId}`);
    }
    return ids;
  }, [payload, ownedWorks]);
  const theatreList = useMemo(() => {
    if (ownedWorks.length) return ownedWorks;
    return catalog;
  }, [ownedWorks, catalog]);
  const observeList = ownedWorks.length ? ownedWorks : catalog;
  const observeGroups = useMemo(() => {
    const labels: Record<string, string> = {
      'a-familiar-burn': 'Burn',
      'the-void': 'Void',
      'life-impressions': 'Impressions',
      'for-her': 'For Her',
      'for-you': 'For You',
      'one-of-ones': '1 of 1',
      'side-notes': 'Side Notes',
    };
    const seen = new Map<string, string>();
    for (const work of observeList) {
      const id = work.seriesId || 'other';
      if (!seen.has(id)) seen.set(id, labels[id] || work.collectionLabel || 'Other');
    }
    return [...seen.entries()].map(([id, label]) => ({ id, label }));
  }, [observeList]);
  const observeShown = observeList.filter((work) => !observeOff.includes(work.seriesId || 'other'));
  const observeCursor = observeWork
    ? observeShown.findIndex((work) => work.id === observeWork.id)
    : -1;

  const tokenTotal = payload?.total ?? 0;
  const total = ownedWorks.length + (isWinner ? 1 : 0);

  return (
    <>
      <Head>
        <title>
          {viewOnly
            ? `${curator?.name ?? 'A garden'} · Looking · Nikxname`
            : 'Garden · Nikxname'}
        </title>
        <meta
          name="description"
          content={
            viewOnly
              ? 'A looking garden — works held, shown as they are.'
              : 'Garden.. a quiet bed for the Nikxname works you hold.'
          }
          key="description"
        />
        <meta name="robots" content={viewOnly ? 'noindex,nofollow' : 'index,follow'} />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Garden" />
        {carryEligible && gardenG ? (
          <link rel="manifest" href={`/api/garden-manifest?g=${encodeURIComponent(gardenG)}`} />
        ) : null}
        <link rel="canonical" href="https://explore.nikxart.xyz/garden" />
        <meta property="og:title" content="The Garden · Nikxname" key="og-title" />
        <meta
          property="og:description"
          content={
            viewOnly
              ? 'A looking garden — works held, shown as they are.'
              : 'Garden.. a quiet bed for the Nikxname works you hold.'
          }
          key="og-desc"
        />
        <meta property="og:url" content="https://explore.nikxart.xyz/garden" key="og-url" />
        <meta property="og:image" content="https://explore.nikxart.xyz/garden/share.jpg" key="og-image" />
        <meta property="og:image:width" content="1200" key="og-image-w" />
        <meta property="og:image:height" content="630" key="og-image-h" />
        <meta property="og:image:type" content="image/jpeg" key="og-image-type" />
        <meta
          property="og:image:alt"
          content="The Garden: framed paintings by Nikxname"
          key="og-image-alt"
        />
        <meta name="twitter:title" content="The Garden · Nikxname" key="twitter-title" />
        <meta
          name="twitter:description"
          content={
            viewOnly
              ? 'A looking garden — works held, shown as they are.'
              : 'Garden.. a quiet bed for the Nikxname works you hold.'
          }
          key="twitter-desc"
        />
        <meta name="twitter:image" content="https://explore.nikxart.xyz/garden/share.jpg" key="twitter-image" />
      </Head>

      <div className="glow glow-r" />
      <div className="glow glow-b" />

      <div className={`ex ex-garden${dark ? '' : ' theme-light'}${viewOnly ? ' is-looking' : ''}`}>
        <header className="ex-nav">
          <div className="ex-nav-left">
            <a className="ex-mark" href="https://nikxart.xyz">
              Nikxname
            </a>
            <nav className="ex-nav-links" aria-label="Primary">
              <a className="ex-nav-link" href="/">
                Explore
              </a>
              <a className="ex-nav-link ex-nav-who" href="/who">
                Who?
              </a>
              <a className="ex-nav-link" href="/marche">
                Marché
              </a>
            </nav>
          </div>
          <div className="ex-nav-right">
            <SiteBanner />
            {gardenWallet && (
              <span className="ex-garden-addr" title={gardenWallet}>
                {curator ? (
                  <>
                    <span className="ex-garden-addr-name">{curator.name}</span>
                    <span className="ex-garden-addr-title">
                      {viewOnly ? 'Looking' : curator.title}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="ex-garden-addr-name">{shortAddr(gardenWallet)}</span>
                    {viewOnly ? <span className="ex-garden-addr-title">Looking</span> : null}
                  </>
                )}
              </span>
            )}
            <button
              type="button"
              className="ex-theme-btn"
              onClick={() => setDark((v) => !v)}
              aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              <ThemeGlyph dark={dark} />
            </button>
            {!viewOnly && isAtelierAdmin(gardenWallet) ? (
              <a className="ex-nav-link" href="/atelier">
                Atelier
              </a>
            ) : null}
            <a className="ex-nav-garden is-active" href="/garden" aria-current="page">
              Garden
            </a>
          </div>
        </header>

        <section className="ex-garden-hero">
          <h1 className="ex-garden-title">
            <span className="ex-garden-title-garden">
              Gard
              <span className="ex-garden-title-en">
                en
                {inGarden && !viewOnly ? (
                  <button
                    type="button"
                    className="ex-garden-fly"
                    onClick={() => void onEggClick()}
                    aria-label="A quiet mark"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={dark ? '/garden/butterfly-dark.png' : '/garden/butterfly-light.png'}
                      alt={imageAlt('garden-butterfly')}
                      draggable={false}
                    />
                  </button>
                ) : (
                  <span className="ex-garden-fly" aria-hidden="true">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={dark ? '/garden/butterfly-dark.png' : '/garden/butterfly-light.png'}
                      alt={imageAlt('garden-butterfly')}
                      draggable={false}
                    />
                  </span>
                )}
              </span>
            </span>
          </h1>
          <p className="ex-garden-kicker">
            {!viewOnly && wallet && inGarden ? (
              <>
                <span className="ex-garden-kicker-name" onDoubleClick={() => setNameOpen(true)}>
                  {gateKicker}
                </span>
                <button
                  type="button"
                  className={`ex-garden-kicker-edit${nameOpen ? ' is-open' : ''}`}
                  aria-label={gardenName.trim() ? 'Rename the garden' : 'Name the garden'}
                  aria-expanded={nameOpen}
                  onClick={() => setNameOpen((open) => !open)}
                >
                  <svg viewBox="0 0 10 10" aria-hidden="true">
                    <path d="M2 3.6 5 6.4 8 3.6" fill="none" stroke="currentColor" strokeWidth="1" />
                  </svg>
                </button>
              </>
            ) : (
              gateKicker
            )}
          </p>
          {!viewOnly && wallet && inGarden ? (
            <GardenNameField
              wallet={wallet}
              initial={gardenName}
              folded
              open={nameOpen}
              onOpenChange={setNameOpen}
              onSaved={(name, slug) => {
                nameEpoch.current += 1;
                setGardenName(name);
                setGardenLink(slug || '');
                setKeptNote(gardenNameKeptNote(name, gardenShareUrl(wallet, slug || ''), Boolean(name && slug)));
              }}
            />
          ) : null}
          <p className="ex-garden-lead">
            {viewOnly
              ? curator?.lead ?? 'Works held, shown as they are — looking only. No Atelier.'
              : curator?.lead ?? 'A quiet bed of the works you hold.'}
          </p>
          {homeId && inGarden ? (
            <p className="ex-garden-home">
              {homePiece ? `${homePiece.work.title} is home.` : 'Your acquisition is on its way into the beds.'}
            </p>
          ) : null}
          {viewOnly && status === 'error' ? (
            <a className="ex-garden-enter is-quiet" href="/garden">
              Enter your garden
            </a>
          ) : null}

          {!viewOnly && (status === 'idle' || status === 'connecting' || status === 'error') ? (
            <>
              <button
                type="button"
                className="ex-garden-enter"
                onClick={() => void connect()}
                disabled={status === 'connecting'}
              >
                {status === 'connecting' ? 'Opening the gate…' : 'Enter with wallet'}
              </button>
              <p className="ex-garden-status">
                Read-only.. connecting shows what you hold. Nothing to sign, nothing to pay.
              </p>
            </>
          ) : null}

          {status === 'loading' && <p className="ex-garden-status">{note || 'Walking the beds…'}</p>}
          {note && status !== 'loading' && <p className="ex-garden-status">{note}</p>}
        </section>

        {status === 'empty' && (
          <div className="ex-garden-grounds">
            {isWinner ? (
              <WinnerAcquisition
                onAtelier={() => {
                  setOpenWall(null);
                  setHangSeed(getVoicesWorks());
                  setArrangeOpen(true);
                  setObserveOpen(false);
                }}
                onSelect={setSelected}
              />
            ) : null}
            <KeptWalls
              walls={keptWalls}
              catalog={catalog}
              viewOnly={viewOnly}
              onOpen={openKept}
              onRemove={(id) => void removeWall(id)}
              onReorder={viewOnly ? undefined : arrangeKept}
            />
            <div className="ex-garden-toolbar">
              <p className="ex-garden-count">
                {isWinner ? 'Your garden' : viewOnly ? 'Looking' : 'Studio book'}
              </p>
              <div className="ex-garden-toolbar-actions">
                {isAtelierAdmin(gardenWallet) && !viewOnly ? (
                  <>
                    <button type="button" className="ex-garden-arrange-btn" onClick={() => setBookMode('book')}>
                      Catalogue
                    </button>
                    <button type="button" className="ex-garden-arrange-btn" onClick={() => setBookMode('offers')}>
                      Offers
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  className={`ex-garden-arrange-btn${observeOpen && !observeWork ? ' is-open' : ''}`}
                  onClick={() => {
                    setObserveOpen(true);
                    setObserveWork(null);
                    setArrangeOpen(false);
                  }}
                >
                  Observation
                </button>
                {!viewOnly ? (
                  <button
                    type="button"
                    className={`ex-garden-arrange-btn${arrangeOpen ? ' is-open' : ''}`}
                    onClick={() => {
                      setOpenWall(null);
                      setHangSeed(null);
                      setArrangeOpen(true);
                      setObserveOpen(false);
                    }}
                  >
                    Your Atelier
                  </button>
                ) : null}
              </div>
            </div>
            {isWinner ? null : (
              <p className="ex-garden-empty">This garden is still waiting for its first planting.</p>
            )}
          </div>
        )}

        {status === 'ready' && payload?.beds && (
          <div className="ex-garden-grounds">
            {isWinner ? (
              <WinnerAcquisition
                onAtelier={() => {
                  setOpenWall(null);
                  setHangSeed(getVoicesWorks());
                  setArrangeOpen(true);
                  setObserveOpen(false);
                }}
                onSelect={setSelected}
              />
            ) : null}
            <KeptWalls
              walls={keptWalls}
              catalog={catalog}
              viewOnly={viewOnly}
              onOpen={openKept}
              onRemove={(id) => void removeWall(id)}
              onReorder={viewOnly ? undefined : arrangeKept}
            />
            <div className="ex-garden-toolbar">
              <p className="ex-garden-count">
                {total} work{total === 1 ? '' : 's'} in the soil
                {!isWinner && tokenTotal > total ? ` · ${tokenTotal} tokens` : ''}
                {viewOnly ? ' · looking' : ''}
              </p>
              {viewOnly ? (
                <div className="ex-garden-toolbar-actions">
                  <span className="ex-garden-looking">View only</span>
                  <button
                    type="button"
                    className={`ex-garden-arrange-btn${observeOpen && !observeWork ? ' is-open' : ''}`}
                    onClick={() => {
                      setObserveOpen(true);
                      setObserveWork(null);
                    }}
                  >
                    Observation
                  </button>
                </div>
              ) : (
                <div className="ex-garden-toolbar-actions">
                  {isAtelierAdmin(gardenWallet) ? (
                    <>
                      <button type="button" className="ex-garden-arrange-btn" onClick={() => setBookMode('book')}>
                        Catalogue
                      </button>
                      <button type="button" className="ex-garden-arrange-btn" onClick={() => setBookMode('offers')}>
                        Offers
                      </button>
                    </>
                  ) : null}
                  <button
                    type="button"
                    className={`ex-garden-arrange-btn${observeOpen && !observeWork ? ' is-open' : ''}`}
                    onClick={() => {
                      setObserveOpen(true);
                      setObserveWork(null);
                      setArrangeOpen(false);
                    }}
                  >
                    Observation
                  </button>
                  <button
                    type="button"
                    className={`ex-garden-arrange-btn${arrangeOpen ? ' is-open' : ''}`}
                    onClick={() => {
                      setOpenWall(null);
                      setHangSeed(null);
                      setArrangeOpen(true);
                      setObserveOpen(false);
                    }}
                  >
                    Your Atelier
                  </button>
                </div>
              )}
            </div>
            {displayBeds.map((bed, index) => (
              <section
                key={bed.seriesId}
                data-bed={bed.seriesId}
                tabIndex={reordering ? 0 : undefined}
                className={`ex-garden-bed${collapsedBeds.includes(bed.seriesId) ? ' is-closed' : ''}${
                  reordering ? ' is-reordering' : ''
                }${dragBed === bed.seriesId ? ' is-dragging' : ''}`}
                onKeyDown={(event) => {
                  if (!reordering) return;
                  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                  const target = event.target as HTMLElement;
                  const via = target.closest('.is-up') ? 'up' : target.closest('.is-down') ? 'down' : 'row';
                  event.preventDefault();
                  shiftBed(bed.seriesId, event.key === 'ArrowUp' ? -1 : 1, via);
                }}
              >
                {reordering ? (
                  <div className="ex-garden-reorganize-bar">
                    <button
                      type="button"
                      className="ex-garden-reorganize-move is-up"
                      aria-label={`Move ${bed.label} up`}
                      disabled={index === 0}
                      onClick={() => shiftBed(bed.seriesId, -1, 'up')}
                    >
                      <span aria-hidden="true">↑</span>
                    </button>
                    <button
                      type="button"
                      className="ex-garden-reorganize-grip"
                      aria-label={`Reorder ${bed.label}`}
                      onPointerDown={(event) => {
                        if (event.button !== 0) return;
                        bedDrag.current = {
                          id: bed.seriesId,
                          pointer: event.pointerId,
                          y: event.clientY,
                          moved: false,
                        };
                        bedOrderLive.current = displayBeds.map((item) => item.seriesId);
                        try {
                          event.currentTarget.setPointerCapture(event.pointerId);
                        } catch {
                          /* Window pointer listeners still follow the grip. */
                        }
                      }}
                    >
                      <span className="ex-garden-reorganize-grip-mark" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="ex-garden-reorganize-move is-down"
                      aria-label={`Move ${bed.label} down`}
                      disabled={index === displayBeds.length - 1}
                      onClick={() => shiftBed(bed.seriesId, 1, 'down')}
                    >
                      <span aria-hidden="true">↓</span>
                    </button>
                  </div>
                ) : null}
                <button
                  type="button"
                  className="ex-garden-bed-head"
                  aria-expanded={!collapsedBeds.includes(bed.seriesId)}
                  tabIndex={reordering ? -1 : undefined}
                  onClick={() => {
                    if (reordering) return;
                    setCollapsedBeds((prev) => {
                      const next = prev.includes(bed.seriesId)
                        ? prev.filter((id) => id !== bed.seriesId)
                        : [...prev, bed.seriesId];
                      try {
                        window.localStorage.setItem('ex-garden-beds-collapsed', JSON.stringify(next));
                      } catch {
                        /* ignore */
                      }
                      return next;
                    });
                  }}
                >
                  <h2>{bed.label}</h2>
                  <span>
                    {bed.tokens.length}
                    <i aria-hidden="true">{collapsedBeds.includes(bed.seriesId) ? '+' : '–'}</i>
                  </span>
                </button>
                {(() => {
                  const slots: (GardenToken | null)[] = [null, null, null];
                  const rest: GardenToken[] = [];
                  for (const token of bed.tokens) {
                    const rank = voicesPanelRank({
                      title: token.name,
                      tokenId: token.tokenId,
                      contract: token.contract,
                    });
                    if (rank == null || slots[rank]) rest.push(token);
                    else slots[rank] = token;
                  }
                  const bloom = (token: GardenToken) => {
                    const work = asTheatreWork(token, catalog);
                    const thumb = work.coverUrl || token.previewUrl;
                    const rank = voicesPanelRank({
                      title: token.name,
                      tokenId: token.tokenId,
                      contract: token.contract,
                    });
                    const face = rank == null ? work.title || token.name : voicesPanelLabel(rank);
                    return (
                      <motion.button
                        key={`${token.contract}-${token.tokenId}`}
                        type="button"
                        className={`ex-garden-bloom${work.tags?.includes('embers') ? ' is-ember' : ''}${
                          homeId === work.id || homeId === `${bed.seriesId}-${token.tokenId}` ? ' is-home' : ''
                        }`}
                        data-piece={work.id}
                        data-hold={`${bed.seriesId}-${token.tokenId}`}
                        tabIndex={reordering ? -1 : undefined}
                        onClick={() => {
                          if (reordering) return;
                          setSelected(work);
                        }}
                        whileHover={reordering ? undefined : { y: -4 }}
                        transition={{ duration: 0.25 }}
                      >
                        <span className="ex-garden-bloom-media">
                          {thumb ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={thumb}
                              alt={rank == null ? work.title || token.name : `Voices Of Time, ${face}`}
                              loading="lazy"
                              decoding="async"
                              onError={(e) => {
                                const img = e.currentTarget;
                                const src = img.src;
                                if (token.previewUrl && src !== token.previewUrl) {
                                  img.src = token.previewUrl;
                                  return;
                                }
                                if (src.includes('-anim.gif')) {
                                  img.src = src.replace('-anim.gif', '.avif');
                                  return;
                                }
                                if (src.includes('-anim.avif')) {
                                  img.src = src.replace('-anim.avif', '.avif');
                                  return;
                                }
                                img.onerror = null;
                                img.removeAttribute('src');
                              }}
                            />
                          ) : (
                            <span className="ex-garden-bloom-fallback" />
                          )}
                        </span>
                        <span className="ex-garden-bloom-name">{face}</span>
                        {token.quantity > 1 && <span className="ex-garden-bloom-qty">×{token.quantity}</span>}
                      </motion.button>
                    );
                  };
                  return (
                    <>
                      {slots.some(Boolean) ? (
                        <div className="ex-garden-voices">
                          <p className="ex-garden-voices-title">Voices Of Time</p>
                          <div className="ex-voices-row" aria-label="Voices Of Time">
                            {slots.map((token, index) =>
                              token ? bloom(token) : <span key={`voices-${index}`} className="ex-garden-voices-gap" aria-hidden />,
                            )}
                          </div>
                        </div>
                      ) : null}
                      {rest.length ? <div className="ex-garden-row">{rest.map(bloom)}</div> : null}
                    </>
                  );
                })()}
              </section>
            ))}
            {!viewOnly && displayBeds.length >= 2 ? (
              <button
                type="button"
                className="ex-garden-reorganize"
                aria-pressed={reordering}
                onClick={toggleReorder}
              >
                {reordering ? 'Done' : 'Reorganize'}
              </button>
            ) : null}
          </div>
        )}

        {gardenWallet && inGarden ? (
          <div className="ex-garden-share">
            {carryEligible && !appInstalled ? (
              <GardenCarry g={gardenG} installEvent={installEvent} onDismiss={dismissCarry} />
            ) : null}
            <p className="ex-garden-share-kicker">
              {viewOnly ? 'This garden’s looking link' : 'Your looking link'}
            </p>
            <p className="ex-garden-share-lead">
              {viewOnly
                ? 'Works can be opened. This garden is looking only — no Atelier.'
                : `Open this on a phone, or share it.${
                    gardenLink
                      ? ' The name is the link.'
                      : gardenName.trim()
                        ? ' This name stays on the gate. The wallet address still opens the garden.'
                        : ''
                  } Friends can look at the works and open any wall you have kept. They cannot hang.`}
            </p>
            <div className="ex-garden-share-row">
              <code className={`ex-garden-share-url${keptNote ? ' is-fresh' : ''}`}>
                {gardenShareUrl(gardenWallet, gardenLink)}
              </code>
              <button type="button" className="ex-garden-share-copy" onClick={() => void copyGardenLink()}>
                {copied ? 'Copied' : 'Copy link'}
              </button>
            </div>
            {!viewOnly && keptNote ? <p className="ex-garden-share-note">{keptNote}</p> : null}
            {viewOnly ? (
              appMode ? null : (
                <p className="ex-garden-share-note">
                  This is yours? <a href="/garden">Enter with wallet</a> to hang.
                </p>
              )
            ) : (
              <LookingPair wallet={gardenWallet} />
            )}
          </div>
        ) : null}

        <p className="ex-garden-foot">Sit for a moment with art..</p>
        <footer className="ex-footer">
          <span className="ex-footer-copy">© 2026 Nikxname · Garden</span>
          <div className="ex-footer-links">
            <a href="/marche">Marché</a>
            <a
              href="https://x.com/nikxname"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="@nikxname on X, opens in a new tab"
            >
              X
            </a>
            <a href="/inquiries">Inquiries</a>
            <CollectorFold />
          </div>
        </footer>

        <AnimatePresence>
          {showTop && inGarden && (
            <motion.button
              type="button"
              className="ex-garden-to-top"
              aria-label="Back to top"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M6 14l6-6 6 6"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {eggOpen && (
          <motion.div
            className="ex-garden-egg-veil"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setEggOpen(false)}
          >
            <motion.p
              className="ex-garden-egg-note"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              onClick={(e) => e.stopPropagation()}
            >
              There was something here.. Try again another day!
            </motion.p>
          </motion.div>
        )}
      </AnimatePresence>

      {inGarden && !viewOnly && !arrangeOpen ? (
        <LookBook
          open={lookOpen}
          catalogue={catalog}
          ownedIds={ownedIds}
          onToggle={() => setLookOpen((v) => !v)}
          onHang={(w) => {
            setOpenWall(null);
            setHangSeed(w);
            setArrangeOpen(true);
            setLookOpen(false);
          }}
          onObserve={(w) => {
            setObserveWork(w);
            setObserveOpen(false);
            setLookOpen(false);
          }}
        />
      ) : null}

      {observeOpen && !observeWork ? (
        <div className="ex-observe-room" role="dialog" aria-modal="true" aria-label="Observation">
          <header>
            <p>Observation</p>
            <button type="button" className="ex-look-close" onClick={() => setObserveOpen(false)} aria-label="Close">
              ✕
            </button>
          </header>
          {observeGroups.length > 1 ? (
            <div className="ex-observe-filters" role="toolbar" aria-label="Collections">
              {observeGroups.map((group) => {
                const on = !observeOff.includes(group.id);
                return (
                  <button
                    key={group.id}
                    type="button"
                    className={on ? 'is-on' : ''}
                    aria-pressed={on}
                    onClick={() =>
                      setObserveOff((prev) =>
                        prev.includes(group.id) ? prev.filter((id) => id !== group.id) : [...prev, group.id],
                      )
                    }
                  >
                    {group.label}
                  </button>
                );
              })}
            </div>
          ) : null}
          <div className="ex-observe-grid">
            {observeShown.map((w) => (
              <button
                key={w.id}
                type="button"
                aria-label={w.title}
                onClick={() => setObserveWork(w)}
              >
                <span className="ex-observe-tile">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={catalogueThumbUrl(w.coverUrl, 240) || w.coverUrl} alt="" loading="lazy" />
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {observeWork ? (
        <CanvasLook
          src={observeStillUrl(observeWork)}
          alt={observeWork.title}
          title={observeWork.title}
          onClose={() => {
            setObserveWork(null);
            setObserveOpen(true);
          }}
          onPrev={
            observeCursor > 0
              ? () => {
                  const prev = observeShown[observeCursor - 1];
                  if (prev) setObserveWork(prev);
                }
              : undefined
          }
          onNext={
            observeCursor >= 0 && observeCursor < observeShown.length - 1
              ? () => {
                  const next = observeShown[observeCursor + 1];
                  if (next) setObserveWork(next);
                }
              : undefined
          }
        />
      ) : null}

      {bookMode && gardenWallet && !viewOnly ? (
        <CatalogueBook
          mode={bookMode}
          wallet={gardenWallet}
          holdings={(payload?.beds || []).flatMap((b) => b.tokens)}
          onClose={() => setBookMode(null)}
        />
      ) : null}

      <AnimatePresence>
        {arrangeOpen && (!viewOnly || openWall) && (
          <ArrangeWall
            key={openWall?.id ?? 'arrange'}
            works={atelierWorks}
            catalogue={catalog}
            seed={openWall ? null : hangSeed}
            recall={recall}
            locked={viewOnly}
            onKeep={viewOnly ? undefined : keepWall}
            onClose={() => {
              setArrangeOpen(false);
              setHangSeed(null);
              setOpenWall(null);
            }}
            onObserve={(w) => {
              setArrangeOpen(false);
              setObserveWork(w);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {selected && (
          <WorkStage
            work={selected}
            works={theatreList}
            onClose={() => setSelected(null)}
            onNavigate={setSelected}
            printRequest={printRequest}
          />
        )}
      </AnimatePresence>
    </>
  );
}
