import type { ExploreWork } from '../config/catalog';
import { WorkCard } from './WorkCard';

type Props = {
  works: ExploreWork[];
  activeId?: string;
  onSelect: (work: ExploreWork) => void;
};

function holderColour(work: ExploreWork): string | null {
  const colour = (work.subtitle || '').trim();
  if (!colour) return null;
  if (work.title.trim().toLowerCase() === colour.toLowerCase()) return null;
  return colour;
}

function EmberTile({
  work,
  index,
  activeId,
  onSelect,
}: {
  work: ExploreWork;
  index: number;
  activeId?: string;
  onSelect: (work: ExploreWork) => void;
}) {
  const colour = holderColour(work);
  return (
    <div className={`ex-ember-tile${colour ? ' is-named' : ''}`}>
      <WorkCard
        work={work}
        index={index}
        compact
        isActive={activeId === work.id}
        onSelect={onSelect}
      />
      {colour ? (
        <p className="ex-ember-colour">
          <i aria-hidden="true" />
          {colour}
        </p>
      ) : null}
    </div>
  );
}

export function AfbEmbers({ works, activeId, onSelect }: Props) {
  if (!works.length) return null;
  return (
    <section className="ex-afb-embers" aria-label="Flutter Into The Embers">
      <p className="ex-afb-embers-line">Holders named theirs once.. the rest are still unnamed.</p>
      <p className="ex-afb-embers-legend">● named by its holder</p>
      <div className="ex-grid ex-grid--embers ex-embers-all">
        {works.map((work, i) => (
          <EmberTile key={work.id} work={work} index={i} activeId={activeId} onSelect={onSelect} />
        ))}
      </div>
    </section>
  );
}
