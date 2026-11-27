import { useState } from 'react';

const LIMIT = 150;

type Props = {
  text: string;
  full?: string;
  className?: string;
};

export function SeriesCopy({ text, full, className }: Props) {
  const [open, setOpen] = useState(false);
  const lead = text.trim();
  const statement = full?.trim() ?? '';
  if (statement && statement !== lead) {
    return (
      <div className="ex-series-copy">
        <p className={className}>{open ? statement : lead}</p>
        <button type="button" className="ex-series-more" onClick={() => setOpen((v) => !v)}>
          {open ? 'Show less' : 'Read more'}
        </button>
      </div>
    );
  }
  if (lead.length <= LIMIT) {
    return <p className={className}>{lead}</p>;
  }
  const clipped = lead.slice(0, LIMIT).replace(/\s+\S*$/, '').trimEnd();
  return (
    <div className="ex-series-copy">
      <p className={className}>{open ? lead : `${clipped}…`}</p>
      <button type="button" className="ex-series-more" onClick={() => setOpen((v) => !v)}>
        {open ? 'Show less' : 'Read more'}
      </button>
    </div>
  );
}
