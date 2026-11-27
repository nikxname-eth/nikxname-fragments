/** Drawn marks. Text arrows and sun/moon glyphs render as emoji on iOS. */

export function OutArrow() {
  return (
    <svg className="ex-out" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path
        d="M2.75 9.25 9.25 2.75M5.15 2.75H9.25V6.85"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function WayArrow({ dir }: { dir: 'left' | 'right' }) {
  const lead = dir === 'left';
  return (
    <svg className={lead ? 'ex-way is-lead' : 'ex-way'} viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path
        d={lead ? 'M10 6H2.4M5.15 3 2.15 6l3 3' : 'M2 6h7.6M6.85 3 9.85 6l-3 3'}
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Sun while the page is dark (switch to light). Moon while the page is light. */
export function ThemeGlyph({ dark }: { dark: boolean }) {
  return dark ? (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  ) : (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M21 14.5A8.5 8.5 0 1110.5 3a7 7 0 0010.5 11.5z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}
