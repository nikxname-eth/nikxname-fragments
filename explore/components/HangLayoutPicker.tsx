import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { LAYOUTS, layoutFor } from '../lib/hang-layouts';

const QUICK = ['1', '2', '3'];

const GROUPS: { caption: string; ids: string[] }[] = [
  { caption: 'Across', ids: ['1', '2', '3', '4', '5'] },
  { caption: 'Stacked', ids: ['2v', '3v'] },
  { caption: 'Grid', ids: ['2x2'] },
];

const ACROSS: Record<number, { w: number; h: number; gap: number }> = {
  1: { w: 8, h: 14, gap: 0 },
  2: { w: 8, h: 14, gap: 2 },
  3: { w: 7, h: 14, gap: 2 },
  4: { w: 5.5, h: 12, gap: 1.5 },
  5: { w: 4.4, h: 11, gap: 1.2 },
};

function LayoutGlyph({ layout, marked }: { layout: { cols: number; rows: number }; marked?: boolean }) {
  const { cols, rows } = layout;
  const rects: { x: number; y: number; w: number; h: number }[] = [];
  const across = rows === 1 ? ACROSS[cols] : undefined;
  if (across) {
    const total = cols * across.w + (cols - 1) * across.gap;
    let x = (28 - total) / 2;
    const y = (16 - across.h) / 2;
    for (let i = 0; i < cols; i += 1) {
      rects.push({ x, y, w: across.w, h: across.h });
      x += across.w + across.gap;
    }
  } else {
    const gap = 1.5;
    const side = Math.min((26 - gap * (cols - 1)) / cols, (14 - gap * (rows - 1)) / rows);
    const totalW = cols * side + (cols - 1) * gap;
    const totalH = rows * side + (rows - 1) * gap;
    const x0 = (28 - totalW) / 2;
    const y0 = (16 - totalH) / 2;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        rects.push({ x: x0 + c * (side + gap), y: y0 + r * (side + gap), w: side, h: side });
      }
    }
  }
  return (
    <span className={`ex-arrange-hang-mark${marked ? ' is-on' : ''}`}>
      <svg className="ex-arrange-hang-glyph" viewBox="0 0 28 16" width="28" height="16" aria-hidden>
        {rects.map((rect, i) => (
          <rect
            key={i}
            x={rect.x}
            y={rect.y}
            width={rect.w}
            height={rect.h}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.25"
          />
        ))}
      </svg>
    </span>
  );
}

export function HangLayoutPicker({
  layoutId,
  onChange,
}: {
  layoutId: string;
  onChange: (id: string) => void;
}) {
  const layout = layoutFor(layoutId);
  const quick = QUICK.includes(layout.id);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    const top = rootRef.current?.closest('.ex-arrange-top');
    if (menu && top) {
      const bottom = top.getBoundingClientRect().bottom;
      menu.style.setProperty('--arrange-menu-top', `${Math.round(bottom + 8)}px`);
    }
    menu?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const choose = (id: string) => {
    onChange(id);
    setOpen(false);
    toggleRef.current?.focus();
  };

  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      if (!items.length) return;
      const dir = e.key === 'ArrowDown' ? 1 : -1;
      const next = items[(index + dir + items.length) % items.length];
      next?.focus();
      return;
    }
    if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      e.stopPropagation();
      (e.key === 'Home' ? items[0] : items[items.length - 1])?.focus();
      return;
    }
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      toggleRef.current?.focus();
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      const id = (e.target as HTMLElement).dataset.layout;
      if (!id) return;
      e.preventDefault();
      e.stopPropagation();
      choose(id);
    }
  };

  return (
    <>
      {QUICK.map((id) => {
        const item = layoutFor(id);
        const on = layout.id === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className={`ex-arrange-mode ex-arrange-hang-btn${on ? ' is-on' : ''}`}
            onClick={() => onChange(item.id)}
            title={item.label}
            aria-label={item.label}
            aria-pressed={on}
          >
            <LayoutGlyph layout={item} marked={on} />
            <span className="ex-arrange-mode-label">{item.label}</span>
          </button>
        );
      })}
      <div className="ex-arrange-more" ref={rootRef}>
        <button
          ref={toggleRef}
          type="button"
          className={`ex-arrange-more-toggle ex-arrange-hang-btn${!quick || open ? ' is-on' : ''}`}
          aria-label="More hangs"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={menuId}
          title={quick ? 'Quadriptych and pentaptych' : layout.label}
          onClick={() => setOpen((value) => !value)}
        >
          {quick ? null : (
            <>
              <LayoutGlyph layout={layout} marked />
              <span className="ex-arrange-more-name">{layout.label}</span>
            </>
          )}
          <svg className="ex-arrange-hang-chevron" viewBox="0 0 10 6" width="10" height="6" aria-hidden>
            <path d="M1 1.2 5 4.6 9 1.2" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {open ? (
          <div
            ref={menuRef}
            id={menuId}
            className="ex-arrange-more-menu"
            role="menu"
            aria-label="Hangs"
            onKeyDown={onMenuKey}
          >
            {GROUPS.map((group) => (
              <div key={group.caption} className="ex-arrange-more-group">
                <p className="ex-arrange-more-cap">{group.caption}</p>
                {group.ids.map((id) => {
                  const item = LAYOUTS.find((entry) => entry.id === id) ?? layoutFor(id);
                  const on = layout.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitemradio"
                      data-layout={item.id}
                      className={`ex-arrange-mode ex-arrange-more-item${on ? ' is-on' : ''}`}
                      aria-checked={on}
                      onClick={() => choose(item.id)}
                    >
                      <LayoutGlyph layout={item} marked={on} />
                      <span className="ex-arrange-more-name">{item.label}</span>
                      <span className="ex-arrange-more-meta">
                        {item.cols} × {item.rows}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </>
  );
}
