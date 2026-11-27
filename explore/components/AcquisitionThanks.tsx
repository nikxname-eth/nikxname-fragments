import { useState } from 'react';
import { GardenNameField } from './GardenNameField';

type Props = {
  title: string;
  homeId: string;
  wallet?: string | null;
};

export function AcquisitionThanks({ title, homeId, wallet }: Props) {
  const [named, setNamed] = useState(false);
  const href = `/garden?home=${encodeURIComponent(homeId)}`;

  return (
    <div className="ex-acquire">
      <p className="ex-acquire-kicker">Acquired</p>
      <h2>Congratulations</h2>
      <p className="ex-acquire-title">{title} is yours.</p>
      <p className="ex-acquire-lead">
        It will meet you in the Garden. Sit with it there.
      </p>
      <a className="ex-garden-enter" href={href}>
        Sit with it
      </a>
      {wallet && !named ? (
        <GardenNameField wallet={wallet} onSaved={(name) => setNamed(Boolean(name))} />
      ) : named ? (
        <p className="ex-acquire-lead">The name is on the gate of your Garden.</p>
      ) : null}
    </div>
  );
}
