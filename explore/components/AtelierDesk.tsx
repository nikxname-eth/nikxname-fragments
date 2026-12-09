import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { OutArrow } from './Marks';
import { formatEther, getAddress, parseEther } from 'viem';
import { atelierAuthHeaders } from '../lib/atelierAuth';
import { ARTIST_MINT_WALLET, isArtistWallet } from '../lib/collectors';
import { listingFamily } from '../lib/listingFamily';
import { editionIdentity } from '../lib/editionIdentity';
import { NIKX_CONTRACTS } from '../lib/contracts';
import { buildListing, nowStart } from '../lib/seaport/build';
import { getCounter, isApprovedForAll } from '../lib/seaport/client';
import { jsonComponents, parseComponents } from '../lib/seaport/codec';
import { OPENSEA_CONDUIT, SEAPORT_1_6 } from '../lib/seaport/constants';
import {
  approveConduitCalldata,
  cancelCalldata,
  ensureChain,
  fulfillCalldata,
  sendTx,
  signOrderComponents,
} from '../lib/seaport/wallet';
import { resolveRecipient, tailMatches, transferCalldata, transferGuard, type ResolvedRecipient } from '../lib/transferNft';

type SaleWindow = { workId: string; mode: 'offers'; startTime: number; endTime: number };

type DeskWork = {
  id: string;
  seriesId?: string;
  title: string;
  contract: `0x${string}`;
  tokenId: string;
  chain: 'ethereum' | 'base';
  standard: 'erc721' | 'erc1155';
  quantityStudio: number;
  coverUrl?: string;
  listing: null | {
    orderHash: `0x${string}`;
    priceWei: string;
    priceEth: string;
    startTime: number;
    endTime: number;
  };
  offerCount: number;
  bestOfferWei?: string;
  window?: (SaleWindow & { reserveWei?: string }) | null;
  family?: { id: string; label: string };
};

type Flags = {
  publicBuyEnabled: boolean;
  publicOfferEnabled: boolean;
  note: string;
  updatedAt?: string;
};

type Draft = { price: string; goLive: string; days: string; reserve: string; stagger: string };
type Policy = { familyId: string; maxLive: number };

type Eth = { request: (args: { method: string; params?: unknown[] }) => Promise<unknown> };

type Props = {
  wallet: string;
  signature: string;
  readOnly: boolean;
};

function whenUnix(goLive: string): bigint {
  if (!goLive) return nowStart();
  const t = Math.floor(new Date(goLive).getTime() / 1000);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(t) || t <= now + 45) return nowStart();
  return BigInt(t);
}

function fmtWhen(unix: number) {
  if (!unix) return '';
  return new Date(unix * 1000).toLocaleString();
}

function listingStillLive(listing: { endTime: number } | null | undefined, now: number) {
  return Boolean(listing && !(listing.endTime < now));
}

export function deskListingClause(
  listing: { priceEth: string; startTime: number; endTime: number } | null,
  now: number,
  fmt: (unix: number) => string,
): string {
  if (!listing) return ' · not listed';
  if (listing.endTime < now) return ` · Expired · was ${listing.priceEth} ETH · ended ${fmt(listing.endTime)}`;
  if (listing.startTime > now + 30) return ` · buy now ${listing.priceEth} ETH · opens ${fmt(listing.startTime)}`;
  return ` · buy now ${listing.priceEth} ETH · until ${fmt(listing.endTime)}`;
}

function listFailure(raw: string): string {
  const known: Record<string, string> = {
    unauthorized: 'The studio signature was not accepted. Reconnect the studio wallet and list again.',
    not_held: 'That piece is not held by the studio wallet.',
    recover: 'The wallet signature did not match 0x81c306BCDc036F334ef4FB8F85a8e6be730a0763. Choose that account in the wallet, stay on Ethereum, and retry.',
    studio_account:
      'Choose 0x81c306BCDc036F334ef4FB8F85a8e6be730a0763 in the wallet, then retry.',
    wrong_chain: 'Switch the wallet to Ethereum, then retry.',
    already_listed: 'That piece is already listed. Cancel it before listing again.',
    chain: 'That chain is not open for studio listings.',
    standard: 'That token standard is not open for studio listings.',
    index: 'The listing was signed, and the studio book did not save it. List it again.',
    signature: 'The wallet did not return a Seaport signature.',
    components: 'The order could not be read.',
    contract: 'That contract is not a Nikxname collection.',
    nft: 'The order is missing the token.',
    chain_read: 'Ethereum did not answer the ownership check. List this piece again.',
    book: 'The studio book could not save the listing. List this piece again.',
    failed: 'The studio book could not save the listing. List this piece again.',
    counter: 'The listing counter does not match the wallet. Sign the listing again.',
    expired: 'That listing window has already ended.',
    window: 'The listing window is not valid.',
    duration: 'A listing can run for up to 180 days.',
    conduit: 'The order must use the studio conduit.',
    zone_hash: 'The order zone is not open.',
  };
  if (known[raw]) return known[raw];
  if (/reject|denied|cancel/i.test(raw)) return 'The listing was not signed.';
  if (/failed to fetch|http request failed|timeout|network|chain_read/i.test(raw)) {
    return 'Ethereum did not answer. List this piece again in a moment.';
  }
  if (raw && raw.length > 24) return raw;
  return 'The listing could not be saved.';
}

type BookReply = {
  ok?: boolean;
  error?: string;
  detail?: string;
  hint?: string;
  orderHash?: string;
  window?: { workId: string; mode: 'offers'; startTime: number; endTime: number; reserveWei?: string };
};

async function readBook(res: Response): Promise<BookReply> {
  try {
    return (await res.json()) as BookReply;
  } catch {
    return { ok: false, error: 'book' };
  }
}

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function listingLanded(workId: string): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`/api/market/orders?work=${encodeURIComponent(workId)}&t=${Date.now()}`, {
        cache: 'no-store',
      });
      const data = (await readBook(res)) as BookReply & { listing?: { orderHash?: string } | null };
      if (data.listing?.orderHash) return true;
    } catch {
      /* read again */
    }
    if (attempt < 2) await wait(700);
  }
  return false;
}

function groupDeskWorks(works: DeskWork[]): (DeskWork & { copies: number; members: DeskWork[] })[] {
  const map = new Map<string, DeskWork[]>();
  for (const w of works) {
    const { key } = editionIdentity(w.title, w.seriesId || '');
    const arr = map.get(key) || [];
    arr.push(w);
    map.set(key, arr);
  }
  return [...map.values()].map((members) => {
    const listed = members.find((m) => m.listing) || members[0];
    const { label } = editionIdentity(listed.title, listed.seriesId || '');
    return {
      ...listed,
      title: label,
      copies: members.reduce((n, m) => n + (m.quantityStudio || 1), 0),
      members,
    };
  });
}

export function AtelierDesk({ wallet, signature, readOnly }: Props) {
  const [works, setWorks] = useState<DeskWork[]>([]);
  const [flags, setFlags] = useState<Flags | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [note, setNote] = useState('');
  const [outcome, setOutcome] = useState<{
    id: string;
    tone: 'pending' | 'ok' | 'fail';
    text: string;
    retry?: 'list' | 'offers';
  } | null>(null);
  const [busy, setBusy] = useState('');
  const [collection, setCollection] = useState('all');
  const [sendOpen, setSendOpen] = useState<string | null>(null);
  const [sendTo, setSendTo] = useState('');
  const [sendTail, setSendTail] = useState('');
  const [sendQty, setSendQty] = useState('1');
  const [sendToken, setSendToken] = useState('');
  const [resolved, setResolved] = useState<(ResolvedRecipient & { query: string }) | null>(null);
  const sendToRef = useRef('');
  const [resolveNote, setResolveNote] = useState('');

  const draftOf = (id: string): Draft =>
    drafts[id] || { price: '', goLive: '', days: '30', reserve: '', stagger: '0' };
  const setDraft = (id: string, patch: Partial<Draft>) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...draftOf(id), ...patch } }));
  };

  const load = useCallback(async (fresh = false) => {
    const deskUrl = fresh ? `/api/market/desk?t=${Date.now()}` : '/api/market/desk';
    const [d, f] = await Promise.all([
      fetch(deskUrl, fresh ? { cache: 'no-store' } : undefined),
      fetch('/api/market/flags'),
    ]);
    const desk = (await d.json()) as { works?: DeskWork[]; flags?: Flags; policies?: Policy[] };
    const fl = (await f.json()) as { flags?: Flags };
    setWorks(desk.works || []);
    setFlags(fl.flags || desk.flags || null);
    setPolicies(desk.policies || []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const collections = NIKX_CONTRACTS;
  const visibleWorks = useMemo(() => {
    if (collection === 'all') return works;
    return works.filter((w) => w.seriesId === collection);
  }, [works, collection]);

  const eth = () => (window as unknown as { ethereum?: Eth }).ethereum;

  const openSend = (w: DeskWork & { members?: DeskWork[] }) => {
    setBusy('');
    sendToRef.current = '';
    setSendTo('');
    setSendTail('');
    setSendQty('1');
    setResolved(null);
    setResolveNote('');
    setSendToken(w.tokenId);
    setNote('');
    setSendOpen(w.id);
  };

  const lookUpRecipient = async () => {
    const raw = sendToRef.current.trim();
    setResolved(null);
    setResolveNote('');
    if (!raw) return;
    try {
      const found = await resolveRecipient(raw);
      if (sendToRef.current.trim() !== raw) return;
      if (!found) {
        setResolveNote('That address could not be read.');
        return;
      }
      setResolved({ ...found, query: raw });
    } catch {
      if (sendToRef.current.trim() !== raw) return;
      setResolveNote('That address could not be read.');
    }
  };

  const transfer = async (w: DeskWork & { members?: DeskWork[] }) => {
    if (readOnly || !isArtistWallet(wallet)) return;
    const ethereum = eth();
    if (!ethereum || !resolved || resolved.query !== sendTo.trim()) return;
    const piece = w.members?.find((m) => m.tokenId === sendToken) || w;
    const guard = transferGuard(resolved.address, piece.contract, ARTIST_MINT_WALLET);
    if (guard) {
      setResolveNote(guard);
      return;
    }
    if (!tailMatches(resolved.address, sendTail)) {
      setResolveNote('The last four characters do not match.');
      return;
    }
    const qty = piece.standard === 'erc1155' ? BigInt(sendQty || '0') : 1n;
    const held = BigInt(piece.quantityStudio || 1);
    if (qty < 1n || qty > held) {
      setResolveNote('That quantity is not in the studio.');
      return;
    }
    if (listingStillLive(piece.listing, Math.floor(Date.now() / 1000))) {
      setResolveNote('Cancel the listing before a transfer.');
      return;
    }
    setBusy(w.id);
    setNote('Confirm the transfer in the wallet.');
    try {
      const accounts = (await ethereum.request({ method: 'eth_accounts' })) as string[];
      const from = String(accounts?.[0] || '').toLowerCase();
      if (from !== ARTIST_MINT_WALLET) {
        setNote('Switch the wallet to the studio, then transfer.');
        return;
      }
      const chainId = piece.chain === 'base' ? 8453 : 1;
      await ensureChain(ethereum, chainId);
      const chainNow = String(await ethereum.request({ method: 'eth_chainId' }) || '').toLowerCase();
      const wanted = chainId === 1 ? new Set(['0x1', '0x01']) : new Set(['0x2105']);
      if (!wanted.has(chainNow)) {
        setNote(chainId === 1 ? 'Switch the wallet to Ethereum, then transfer.' : 'Switch the wallet to Base, then transfer.');
        return;
      }
      const data = transferCalldata({
        standard: piece.standard,
        from: ARTIST_MINT_WALLET,
        to: resolved.address,
        tokenId: BigInt(piece.tokenId),
        quantity: qty,
      });
      const hash = await sendTx(ethereum, ARTIST_MINT_WALLET, piece.contract, data);
      setNote(`Transferred ${piece.title} to ${resolved.name || resolved.address}. ${hash}`);
      sendToRef.current = '';
      setSendTo('');
      setSendTail('');
      setResolved(null);
      setSendOpen(null);
      await load(true);
      window.setTimeout(() => void load(true), 12000);
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      const declined = /reject|denied|cancel/i.test(raw);
      setNote(declined ? 'The transfer was not sent.' : 'The transfer could not be sent.');
    } finally {
      setBusy('');
    }
  };

  const report = (id: string, tone: 'pending' | 'ok' | 'fail', text: string, retry?: 'list' | 'offers') => {
    setNote(text);
    setOutcome({ id, tone, text, retry });
  };

  const list = async (w: DeskWork, override?: Partial<Draft>, relistQty?: bigint | null) => {
    if (readOnly) {
      report(w.id, 'fail', 'Listings sign from the studio wallet.', 'list');
      return;
    }
    const ethereum = eth();
    if (!ethereum) {
      report(w.id, 'fail', 'Open this page in a wallet browser.', 'list');
      return;
    }
    const d = { ...draftOf(w.id), ...override };
    if (!d.price.trim()) {
      report(w.id, 'fail', 'Set a buy-now price in ETH.', 'list');
      return;
    }
    const relisting = relistQty !== undefined;
    const storedQty = typeof relistQty === 'bigint' && relistQty > 0n ? relistQty : null;
    const quantity = storedQty ?? 1n;
    const qtyLine = relisting && !storedQty ? 'The stored quantity could not be read. Listing one. ' : '';
    setBusy(w.id);
    report(w.id, 'pending', `${qtyLine}Signing the buy-now for ${w.title}…`);
    try {
      const accounts = (await ethereum.request({ method: 'eth_requestAccounts' })) as string[];
      const selected = accounts?.[0]?.toLowerCase();
      if (selected !== ARTIST_MINT_WALLET) throw new Error('studio_account');
      const chainId = w.chain === 'base' ? 8453 : 1;
      await ensureChain(ethereum, chainId);
      const chainNow = String(await ethereum.request({ method: 'eth_chainId' }));
      if (BigInt(chainNow) !== BigInt(chainId)) throw new Error('wrong_chain');
      const approved = await isApprovedForAll(
        w.chain,
        w.contract,
        ARTIST_MINT_WALLET,
        OPENSEA_CONDUIT,
        w.standard,
      );
      if (!approved) {
        report(w.id, 'pending', 'Approve the conduit for this collection, once, in your wallet…');
        await sendTx(ethereum, ARTIST_MINT_WALLET, w.contract, approveConduitCalldata());
        report(w.id, 'pending', `${qtyLine}Signing the buy-now for ${w.title}…`);
      }
      const counter = await getCounter(w.chain, ARTIST_MINT_WALLET);
      const start = whenUnix(d.goLive);
      const days = BigInt(d.days || '30');
      const priceWei = parseEther(d.price.trim());
      const components = buildListing({
        offerer: ARTIST_MINT_WALLET,
        contract: w.contract,
        tokenId: BigInt(w.tokenId),
        standard: w.standard,
        quantity,
        priceWei,
        counter,
        startTime: start,
        endTime: start + days * 24n * 3600n,
      });
      const until = fmtWhen(Number(start + days * 24n * 3600n));
      report(
        w.id,
        'pending',
        `Confirm in your wallet: list ${w.title} for ${d.price.trim()} ETH until ${until}. The studio receives the full price. This signature lists one piece and does not move any other work.`,
      );
      const seaportSig = await signOrderComponents(ethereum, getAddress(selected), components, chainId);
      report(w.id, 'pending', 'Saving the listing to the studio book…');
      const payload = {
        address: wallet,
        signatureAtelier: signature,
        kind: 'listing' as const,
        chain: w.chain,
        parameters: jsonComponents(components),
        signature: seaportSig,
        title: w.title,
      };
      let data = await readBook(
        await fetch('/api/market/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      );
      if (!data.ok && !['unauthorized', 'recover', 'already_listed', 'not_held', 'family_cap'].includes(data.error || '')) {
        await wait(600);
        data = await readBook(
          await fetch('/api/market/orders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }),
        );
      }
      if (!data.ok && data.error !== 'already_listed') {
        throw new Error(data.hint || (data.error === 'failed' && data.detail ? data.detail : data.error || 'list'));
      }
      report(w.id, 'pending', 'Checking that the listing is saved…');
      const landed = await listingLanded(w.id);
      if (!landed) throw new Error('book');
      const end = Number(start + days * 24n * 3600n);
      const saved = {
        orderHash: (data.orderHash || '0x') as `0x${string}`,
        priceWei: priceWei.toString(),
        priceEth: d.price.trim(),
        startTime: Number(start),
        endTime: end,
      };
      setWorks((prev) => prev.map((item) => (item.id === w.id ? { ...item, listing: saved } : item)));
      const scheduled = saved.startTime * 1000 > Date.now() + 60_000;
      const opened = flags?.publicBuyEnabled
        ? 'It is on the Marché.'
        : 'Turn on Public Buy so the Marché can take payment.';
      report(
        w.id,
        'ok',
        scheduled
          ? `Scheduled ${w.title} at ${d.price.trim()} ETH. Opens ${fmtWhen(saved.startTime)}. ${opened}`
          : `${qtyLine}${relisting ? 'Relisted' : 'Listed'} ${w.title} at ${d.price.trim()} ETH. ${opened}`,
      );
      try {
        await load(true);
      } catch {
        /* the card already shows the saved ask */
      }
      setWorks((prev) => prev.map((item) => (item.id === w.id && !item.listing ? { ...item, listing: saved } : item)));
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      report(w.id, 'fail', listFailure(raw), 'list');
    } finally {
      setBusy('');
    }
  };

  const relist = async (w: DeskWork) => {
    let relistQty: bigint | null = null;
    try {
      const detail = (await fetch(`/api/market/orders?work=${encodeURIComponent(w.id)}`, {
        headers: atelierAuthHeaders(wallet, signature),
        cache: 'no-store',
      }).then((r) => r.json())) as { listing?: { parameters?: unknown } };
      const parameters = parseComponents(detail.listing?.parameters);
      const amount = parameters.offer[0]?.startAmount;
      if (typeof amount === 'bigint' && amount > 0n) relistQty = amount;
    } catch {
      relistQty = null;
    }
    const shown = drafts[w.id];
    const price = shown ? shown.price : w.listing?.priceEth || '';
    const days = shown?.days || '30';
    if (!shown) setDraft(w.id, { price, days, goLive: '' });
    await list(w, { price, days, goLive: '' }, relistQty);
  };

  const maxLiveFor = (familyId: string) => {
    const pol = policies.find((p) => p.familyId === familyId);
    if (pol) return pol.maxLive;
    return familyId.startsWith('will-it-panel-') ? 1 : 0;
  };

  const setMaxLive = async (familyId: string, maxLive: number) => {
    const res = await fetch('/api/market/window', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address: wallet,
        signature,
        as: 'policy',
        familyId,
        maxLive,
      }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (!data.ok) setNote(data.error || 'Could not save family rule.');
    else await load();
  };

  const listRemaining = async (familyId: string) => {
    const fam = listingFamily(works.find((w) => listingFamily(w.title).id === familyId)?.title || '');
    const d = draftOf(`fam-${familyId}`);
    const now = Math.floor(Date.now() / 1000);
    const members = works.filter(
      (w) => listingFamily(w.title).id === familyId && !listingStillLive(w.listing, now),
    );
    const cap = maxLiveFor(familyId);
    const live = works.filter(
      (w) => listingFamily(w.title).id === familyId && listingStillLive(w.listing, now),
    ).length;
    const room = cap > 0 ? Math.max(0, cap - live) : members.length;
    const batch = members.slice(0, Math.max(1, room));
    if (!d.price.trim()) {
      setNote(`Set a buy-now price on ${fam.label} first.`);
      return;
    }
    const stagger = Number(d.stagger || '0');
    const base = d.goLive ? new Date(d.goLive).getTime() : Date.now();
    for (let i = 0; i < batch.length; i++) {
      const goLive =
        stagger > 0
          ? new Date(base + i * stagger * 86400000).toISOString().slice(0, 16)
          : d.goLive;
      setNote(`Listing ${i + 1} of ${batch.length} · ${batch[i].title}`);
      await list(batch[i], { price: d.price, days: d.days, goLive });
    }
  };

  const openOffers = async (w: DeskWork) => {
    if (readOnly) {
      report(w.id, 'fail', 'Auctions open from the studio wallet.', 'offers');
      return;
    }
    const d = draftOf(w.id);
    const start = Number(whenUnix(d.goLive));
    const days = Number(d.days || '7');
    const end = start + Math.max(1, days) * 24 * 3600;
    setBusy(w.id);
    report(w.id, 'pending', `Opening offers on ${w.title}…`);
    const payload = {
      address: wallet,
      signature,
      workId: w.id,
      startTime: start,
      endTime: end,
      reserveEth: d.reserve || undefined,
    };
    try {
      let data = await readBook(
        await fetch('/api/market/window', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      );
      if (!data.ok && data.error !== 'unauthorized') {
        await wait(600);
        data = await readBook(
          await fetch('/api/market/window', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }),
        );
      }
      if (!data.ok || !data.window) throw new Error(data.error || 'window');
      const win = data.window;
      setWorks((prev) => prev.map((item) => (item.id === w.id ? { ...item, window: win } : item)));
      report(
        w.id,
        'ok',
        `Offers are open on ${w.title} until ${fmtWhen(win.endTime)}. Bids collect in WETH until you accept one.`,
      );
      try {
        await load(true);
      } catch {
        /* the card already shows the open window */
      }
      setWorks((prev) => prev.map((item) => (item.id === w.id && !item.window ? { ...item, window: win } : item)));
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      report(w.id, 'fail', raw === 'unauthorized' ? listFailure(raw) : 'The offer window was not saved.', 'offers');
    } finally {
      setBusy('');
    }
  };

  const closeOffers = async (w: DeskWork) => {
    if (readOnly) return;
    setBusy(w.id);
    try {
      const res = await fetch('/api/market/window', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: wallet, signature, workId: w.id }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!data.ok) throw new Error(data.error || 'close');
      setNote(`Closed the offer window on ${w.title}.`);
      await load();
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'Could not close window.');
    } finally {
      setBusy('');
    }
  };

  const cancel = async (w: DeskWork) => {
    if (readOnly || !w.listing) return;
    const ethereum = eth();
    if (!ethereum) return;
    setBusy(w.id);
    setNote(`Cancel ${w.title}. This ends the signed ask. Confirm in your wallet.`);
    try {
      const detail = await fetch(`/api/market/orders?work=${encodeURIComponent(w.id)}`, {
        headers: atelierAuthHeaders(wallet, signature),
        cache: 'no-store',
      }).then((r) => r.json());
      const parameters = parseComponents(detail.listing.parameters);
      const chainId = w.chain === 'base' ? 8453 : 1;
      await ensureChain(ethereum, chainId);
      const txHash = await sendTx(ethereum, ARTIST_MINT_WALLET, SEAPORT_1_6, cancelCalldata(parameters));
      const ack = await fetch('/api/market/orders?action=cancel-ack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderHash: w.listing.orderHash,
          address: wallet,
          signatureAtelier: signature,
          txHash,
        }),
      });
      const data = (await ack.json()) as { ok?: boolean; error?: string };
      if (!data.ok) throw new Error(data.error || 'ack');
      setNote(`Cancelled ${w.title}.`);
      await load();
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'Cancel failed.');
    } finally {
      setBusy('');
    }
  };

  const acceptBest = async (w: DeskWork) => {
    if (readOnly) return;
    const ethereum = eth();
    if (!ethereum) return;
    setBusy(w.id);
    setNote('Loading offer…');
    try {
      const q = new URLSearchParams({
        work: w.id,
        full: 'offers',
      });
      const detail = await fetch(`/api/market/orders?${q}`, {
        headers: atelierAuthHeaders(wallet, signature),
      }).then((r) => r.json());
      const best = (detail.offers || []).sort(
        (a: { priceWei: string }, b: { priceWei: string }) =>
          BigInt(b.priceWei) > BigInt(a.priceWei) ? 1 : -1,
      )[0];
      if (!best) throw new Error('No offer');
      const c = parseComponents(best.parameters);
      const chainId = w.chain === 'base' ? 8453 : 1;
      await ensureChain(ethereum, chainId);
      setNote(
        `Accept ${formatEther(BigInt(best.priceWei))} WETH for ${w.title}. The piece leaves the studio wallet. Confirm in your wallet.`,
      );
      const txHash = await sendTx(
        ethereum,
        ARTIST_MINT_WALLET,
        SEAPORT_1_6,
        fulfillCalldata(c, best.signature),
      );
      await fetch('/api/market/fulfill-ack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderHash: best.orderHash, txHash }),
      });
      setNote(`Accepted offer on ${w.title}.`);
      await load();
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'Accept failed.');
    } finally {
      setBusy('');
    }
  };

  const saveFlags = async (patch: Partial<Flags>) => {
    if (readOnly || !flags) return;
    const res = await fetch('/api/market/flags', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address: wallet,
        signature,
        updatedAt: flags.updatedAt || '',
        publicBuyEnabled: patch.publicBuyEnabled ?? flags.publicBuyEnabled,
        publicOfferEnabled: patch.publicOfferEnabled ?? flags.publicOfferEnabled,
        note: flags.note,
      }),
    });
    const data = (await res.json()) as { ok?: boolean; flags?: Flags; error?: string };
    if (data.ok && data.flags) setFlags(data.flags);
    else setNote(data.error || 'Could not save flags.');
  };

  return (
    <div className="ex-desk">
      <p className="ex-desk-lead">
        Your listing portal. Buy now settles on Seaport in ETH and appears on the Marché. Scheduled
        releases stay unbuyable until the start time. “Open for offers” collects WETH bids until you
        accept one — not an English auction. Public Buy has to be on for anyone else to purchase.
      </p>
      {flags ? (
        <div className="ex-desk-flags">
          <label>
            <input
              type="checkbox"
              checked={flags.publicBuyEnabled}
              disabled={readOnly}
              onChange={(e) => void saveFlags({ publicBuyEnabled: e.target.checked })}
            />
            Public Buy
          </label>
          <label>
            <input
              type="checkbox"
              checked={flags.publicOfferEnabled}
              disabled={readOnly}
              onChange={(e) => void saveFlags({ publicOfferEnabled: e.target.checked })}
            />
            Public Offers (all works)
          </label>
          <a className="ex-desk-preview" href="/market" target="_blank" rel="noopener noreferrer">
            Preview desk <OutArrow />
          </a>
        </div>
      ) : null}
      {note ? <p className="ex-atelier-note">{note}</p> : null}
      {collections.length > 1 ? (
        <div className="ex-share-filters" role="tablist" aria-label="Collection">
          <button
            type="button"
            className={collection === 'all' ? 'is-on' : undefined}
            onClick={() => setCollection('all')}
          >
            All
          </button>
          {collections.map((c) => (
            <button
              key={c.seriesId}
              type="button"
              className={collection === c.seriesId ? 'is-on' : undefined}
              onClick={() => setCollection(c.seriesId)}
            >
              {c.label}
            </button>
          ))}
        </div>
      ) : null}
      {collection !== 'all' && visibleWorks.length === 0 ? (
        <p className="ex-atelier-note">
          Nothing from this collection is in the studio wallet, so there is nothing to list yet.
        </p>
      ) : null}
      {(() => {
        const groups = new Map<string, DeskWork[]>();
        for (const w of visibleWorks) {
          const f = w.family || listingFamily(w.title);
          const arr = groups.get(f.id) || [];
          arr.push(w);
          groups.set(f.id, arr);
        }
        return [...groups.entries()]
          .filter(([, list]) => list.length > 1)
          .map(([id, list]) => {
            const label = list[0].family?.label || listingFamily(list[0].title).label;
            const nowFam = Math.floor(Date.now() / 1000);
            const listed = list.filter((w) => listingStillLive(w.listing, nowFam)).length;
            const open = list.length - listed;
            const d = draftOf(`fam-${id}`);
            const cap = maxLiveFor(id);
            return (
              <section key={id} className="ex-desk-family">
                <h3>{label}</h3>
                <p>
                  {list.length} in studio · {listed} listed · {open} remaining
                  {cap === 1
                    ? ' · one live at a time (a wallet cannot buy the whole set in one sitting)'
                    : ''}
                </p>
                <div className="ex-desk-form">
                  <label>
                    Shared buy now (ETH)
                    <input
                      inputMode="decimal"
                      placeholder="0.008"
                      value={d.price}
                      disabled={readOnly}
                      onChange={(e) => setDraft(`fam-${id}`, { price: e.target.value })}
                    />
                  </label>
                  <label>
                    First go live
                    <input
                      type="datetime-local"
                      value={d.goLive}
                      disabled={readOnly}
                      onChange={(e) => setDraft(`fam-${id}`, { goLive: e.target.value })}
                    />
                  </label>
                  <label>
                    Duration
                    <select
                      value={d.days}
                      disabled={readOnly}
                      onChange={(e) => setDraft(`fam-${id}`, { days: e.target.value })}
                    >
                      <option value="3">3 days</option>
                      <option value="7">7 days</option>
                      <option value="14">14 days</option>
                      <option value="30">30 days</option>
                      <option value="45">45 days</option>
                      <option value="60">60 days</option>
                      <option value="90">90 days</option>
                      <option value="120">120 days</option>
                      <option value="150">150 days</option>
                      <option value="180">180 days</option>
                    </select>
                  </label>
                  <label>
                    Stagger (days)
                    <input
                      inputMode="numeric"
                      value={d.stagger}
                      disabled={readOnly || cap === 1}
                      onChange={(e) => setDraft(`fam-${id}`, { stagger: e.target.value })}
                    />
                  </label>
                  <label>
                    One live at a time
                    <select
                      value={String(cap)}
                      disabled={readOnly}
                      onChange={(e) => void setMaxLive(id, Number(e.target.value))}
                    >
                      <option value="1">Yes — list next after a sale</option>
                      <option value="0">No — allow listing the set at once</option>
                    </select>
                  </label>
                  <div className="ex-desk-actions">
                    <button
                      type="button"
                      disabled={readOnly || !open}
                      onClick={() => void listRemaining(id)}
                    >
                      {cap === 1 ? 'List next remaining' : 'List remaining'}
                    </button>
                  </div>
                </div>
                <p className="ex-desk-hint">
                  On-chain, each Panel is its own token. The real sweep protection is only listing one
                  at a time. A hard “max 1 per wallet across the set” needs a Seaport zone contract —
                  we can add that after this desk is proven.
                </p>
              </section>
            );
          });
      })()}
      <div className="ex-desk-list">
        {groupDeskWorks(visibleWorks).map((w) => {
          const d = draftOf(w.id);
          const now = Math.floor(Date.now() / 1000);
          const liveListing = listingStillLive(w.listing, now);
          const expired = Boolean(w.listing) && !liveListing;
          const offersOpen = Boolean(
            w.window && now >= w.window.startTime && now <= w.window.endTime,
          );
          return (
            <article key={w.id} className="ex-desk-card">
              <header className="ex-desk-card-head">
                {w.coverUrl ? <img src={w.coverUrl} alt="" /> : <span className="ex-desk-ph" />}
                <div>
                  <h3>
                    {w.title}
                    {w.copies > 1 ? ` · ×${w.copies}` : ''}
                  </h3>
                  <p>
                    {w.chain} · {w.standard}
                    {deskListingClause(w.listing, now, fmtWhen)}
                    {offersOpen ? ` · offers until ${fmtWhen(w.window!.endTime)}` : ''}
                    {w.offerCount ? ` · ${w.offerCount} offer${w.offerCount === 1 ? '' : 's'}` : ''}
                    {w.bestOfferWei ? ` · best ${formatEther(BigInt(w.bestOfferWei))} WETH` : ''}
                  </p>
                </div>
              </header>
              {expired && w.listing ? (
                <>
                  <div className="ex-desk-form">
                    <label>
                      Buy now (ETH)
                      <input
                        inputMode="decimal"
                        placeholder="0.008"
                        value={drafts[w.id] ? d.price : w.listing.priceEth}
                        disabled={readOnly}
                        onChange={(e) => setDraft(w.id, { price: e.target.value })}
                      />
                    </label>
                    <label>
                      Duration
                      <select
                        value={d.days}
                        disabled={readOnly}
                        style={{ minHeight: 44 }}
                        onChange={(e) =>
                          setDraft(w.id, {
                            days: e.target.value,
                            price: drafts[w.id] ? d.price : w.listing ? w.listing.priceEth : '',
                          })
                        }
                      >
                        <option value="3">3 days</option>
                        <option value="7">7 days</option>
                        <option value="14">14 days</option>
                        <option value="30">30 days</option>
                        <option value="45">45 days</option>
                        <option value="60">60 days</option>
                        <option value="90">90 days</option>
                        <option value="120">120 days</option>
                        <option value="150">150 days</option>
                        <option value="180">180 days</option>
                      </select>
                    </label>
                    <div className="ex-desk-actions">
                      <button
                        type="button"
                        disabled={readOnly || busy === w.id}
                        style={{ minHeight: 44 }}
                        onClick={() => void relist(w)}
                      >
                        {busy === w.id ? '…' : 'Relist'}
                      </button>
                      {w.offerCount ? (
                        <button
                          type="button"
                          disabled={readOnly || busy === w.id}
                          onClick={() => void acceptBest(w)}
                        >
                          Accept best offer
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <p className="ex-desk-hint">
                    Signs a new listing with the same piece and price. No gas for the signature.
                  </p>
                </>
              ) : w.listing ? (
                <div className="ex-desk-actions">
                  <button type="button" disabled={readOnly || busy === w.id} onClick={() => void cancel(w)}>
                    {busy === w.id ? '…' : 'Cancel listing'}
                  </button>
                  {w.offerCount ? (
                    <button
                      type="button"
                      disabled={readOnly || busy === w.id}
                      onClick={() => void acceptBest(w)}
                    >
                      Accept best offer
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="ex-desk-form">
                  <label>
                    Buy now (ETH)
                    <input
                      inputMode="decimal"
                      placeholder="0.008"
                      value={d.price}
                      disabled={readOnly}
                      onChange={(e) => setDraft(w.id, { price: e.target.value })}
                    />
                  </label>
                  <label>
                    Go live
                    <input
                      type="datetime-local"
                      value={d.goLive}
                      disabled={readOnly}
                      onChange={(e) => setDraft(w.id, { goLive: e.target.value })}
                    />
                  </label>
                  <label>
                    Auction reserve (ETH)
                    <input
                      inputMode="decimal"
                      placeholder="optional"
                      value={d.reserve}
                      disabled={readOnly}
                      onChange={(e) => setDraft(w.id, { reserve: e.target.value })}
                    />
                  </label>
                  <label>
                    Duration
                    <select
                      value={d.days}
                      disabled={readOnly}
                      onChange={(e) => setDraft(w.id, { days: e.target.value })}
                    >
                      <option value="3">3 days</option>
                      <option value="7">7 days</option>
                      <option value="14">14 days</option>
                      <option value="30">30 days</option>
                      <option value="45">45 days</option>
                      <option value="60">60 days</option>
                      <option value="90">90 days</option>
                      <option value="120">120 days</option>
                      <option value="150">150 days</option>
                      <option value="180">180 days</option>
                    </select>
                  </label>
                  <div className="ex-desk-actions">
                    <button type="button" disabled={readOnly || busy === w.id} onClick={() => void list(w)}>
                      {busy === w.id ? '…' : d.goLive ? 'Schedule buy now' : 'List buy now'}
                    </button>
                    <button
                      type="button"
                      disabled={readOnly || busy === w.id}
                      onClick={() => void openOffers(w)}
                    >
                      Start timed auction
                    </button>
                    {w.window ? (
                      <button
                        type="button"
                        disabled={readOnly || busy === w.id}
                        onClick={() => void closeOffers(w)}
                      >
                        Close offers
                      </button>
                    ) : null}
                    {w.offerCount ? (
                      <button
                        type="button"
                        disabled={readOnly || busy === w.id}
                        onClick={() => void acceptBest(w)}
                      >
                        Accept best offer
                      </button>
                    ) : null}
                  </div>
                  <p className="ex-desk-hint">
                    The wallet signs an off-chain Seaport ask. The piece stays in the studio until it sells, and the
                    full price is paid to the studio.
                  </p>
                </div>
              )}
              {outcome?.id === w.id ? (
                <div className={`ex-desk-result is-${outcome.tone}`} role="status">
                  <p>{outcome.text}</p>
                  {outcome.retry ? (
                    <button
                      type="button"
                      disabled={busy === w.id}
                      onClick={() =>
                        void (outcome.retry === 'offers' ? openOffers(w) : expired ? relist(w) : list(w))
                      }
                    >
                      {busy === w.id ? '…' : 'Retry'}
                    </button>
                  ) : null}
                </div>
              ) : null}
              {isArtistWallet(wallet) && !readOnly ? (
                sendOpen === w.id ? (
                  <div className="ex-desk-form ex-desk-send">
                    {w.members.length > 1 ? (
                      <label>
                        Token
                        <select value={sendToken} onChange={(e) => setSendToken(e.target.value)}>
                          {w.members.map((m) => (
                            <option key={m.tokenId} value={m.tokenId}>
                              {m.tokenId}
                              {m.listing ? ' · listed' : ''}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                    {w.standard === 'erc1155' ? (
                      <label>
                        Quantity
                        <input
                          inputMode="numeric"
                          value={sendQty}
                          onChange={(e) => setSendQty(e.target.value.replace(/[^\d]/g, ''))}
                        />
                      </label>
                    ) : null}
                    <label>
                      Recipient
                      <input
                        value={sendTo}
                        placeholder="0x… or name.eth"
                        autoComplete="off"
                        spellCheck={false}
                        onChange={(e) => {
                          sendToRef.current = e.target.value;
                          setSendTo(e.target.value);
                          setResolved(null);
                          setSendTail('');
                          setResolveNote('');
                        }}
                        onBlur={() => void lookUpRecipient()}
                      />
                    </label>
                    {resolved ? (
                      <>
                        <p className="ex-desk-address">
                          {resolved.name ? `${resolved.name} · ` : ''}
                          {resolved.address}
                        </p>
                        <label>
                          Last 4 characters
                          <input
                            value={sendTail}
                            maxLength={4}
                            autoComplete="off"
                            spellCheck={false}
                            onChange={(e) => setSendTail(e.target.value)}
                          />
                        </label>
                      </>
                    ) : null}
                    {resolveNote ? <p className="ex-desk-hint">{resolveNote}</p> : null}
                    <div className="ex-desk-actions">
                      <button
                        type="button"
                        disabled={
                          busy === w.id ||
                          !resolved ||
                          !tailMatches(resolved.address, sendTail) ||
                          Boolean(transferGuard(resolved?.address || '', w.contract, ARTIST_MINT_WALLET))
                        }
                        onClick={() => void transfer(w)}
                      >
                        {busy === w.id ? '…' : 'Send'}
                      </button>
                      <button type="button" onClick={() => setSendOpen(null)}>
                        Close
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="ex-desk-actions">
                    <button type="button" disabled={liveListing} onClick={() => openSend(w)}>
                      Transfer
                    </button>
                    {liveListing ? <p className="ex-desk-hint">Cancel the listing before a transfer.</p> : null}
                  </div>
                )
              ) : null}
            </article>
          );
        })}
      </div>
      {!isArtistWallet(wallet) ? <p className="ex-atelier-note">Desk writes are artist-wallet only.</p> : null}
    </div>
  );
}
