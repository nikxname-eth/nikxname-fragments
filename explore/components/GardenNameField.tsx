import { useEffect, useState } from 'react';
import { GARDEN_NAME_MAX, cleanGardenName, gardenNameKeptNote, gardenNameMessage } from '../lib/gardenName';

type Props = {
  wallet: string;
  initial?: string;
  label?: string;
  /** On the garden gate the field stays folded until they ask for it. */
  folded?: boolean;
  /** When set, the garden name itself owns whether this field is open. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onSaved: (name: string, slug?: string) => void;
};

export function GardenNameField({
  wallet,
  initial = '',
  label = 'Name your garden',
  folded = false,
  open: openProp,
  onOpenChange,
  onSaved,
}: Props) {
  const [draft, setDraft] = useState(initial);
  const [openState, setOpenState] = useState(!folded);
  const open = openProp ?? openState;
  const setOpen = (next: boolean) => {
    if (openProp == null) setOpenState(next);
    onOpenChange?.(next);
  };
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    setDraft(initial);
  }, [initial]);

  const keep = async () => {
    const name = cleanGardenName(draft);
    if (name == null) {
      setNote('A garden name stays within a single short line.');
      return;
    }
    const eth = (
      window as unknown as {
        ethereum?: { request: (a: { method: string; params: string[] }) => Promise<string> };
      }
    ).ethereum;
    if (!eth) {
      setNote('Open this page in a wallet browser to name the garden.');
      return;
    }
    setBusy(true);
    setNote('');
    try {
      const message = gardenNameMessage(wallet, name);
      const hex =
        '0x' +
        Array.from(new TextEncoder().encode(message))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      const signature = String(
        await eth.request({ method: 'personal_sign', params: [hex, wallet] }),
      );
      const res = await fetch('/api/garden-name', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: wallet, signature, name }),
      });
      const data = (await res.json()) as { ok?: boolean; name?: string; slug?: string; error?: string };
      if (!data.ok) {
        setNote(
          data.error === 'taken'
            ? 'Another garden already keeps that name’s link.'
            : 'The name was not kept.',
        );
        return;
      }
      const kept = data.name || '';
      const slug = data.slug || '';
      setDraft(kept);
      onSaved(kept, slug);
      const href = `${window.location.origin}/garden/${slug || wallet.toLowerCase()}`;
      setNote(gardenNameKeptNote(kept, href, Boolean(kept && slug)));
    } catch {
      setNote('The name was not kept.');
    } finally {
      setBusy(false);
    }
  };

  if (folded && !open) return null;

  return (
    <form
      className="ex-garden-name"
      onSubmit={(e) => {
        e.preventDefault();
        void keep();
      }}
    >
      <label>
        <span>{label}</span>
        <input
          value={draft}
          maxLength={GARDEN_NAME_MAX}
          placeholder="A name only you would choose"
          onChange={(e) => setDraft(e.target.value)}
          autoComplete="off"
        />
      </label>
      <button type="submit" className="ex-garden-enter is-quiet" disabled={busy}>
        {busy ? 'Keeping…' : 'Keep'}
      </button>
      {note ? <p>{note}</p> : null}
    </form>
  );
}
