import { useMemo, useState } from 'react';
import Head from 'next/head';
import { ArrangeWall } from '../components/ArrangeWall';
import { exploreCatalogue } from '../lib/gardenWorks';
import { useAfterglowUnlocked, useReleaseTick } from '../lib/afterglowLock';

/** Private mobile hang. The door is the link, not this page. */
export default function FieldPage() {
  const afterglowOpen = useAfterglowUnlocked();
  const releaseTick = useReleaseTick();
  const catalogue = useMemo(() => exploreCatalogue(), [afterglowOpen, releaseTick]);
  const [epoch, setEpoch] = useState(0);

  return (
    <>
      <Head>
        <title>Field</title>
        <meta name="robots" content="noindex,nofollow,noarchive" />
      </Head>
      <ArrangeWall
        key={epoch}
        works={catalogue}
        catalogue={catalogue}
        startFrames={2}
        name="Field"
        sparse
        uploads
        closeLabel="New"
        onClose={() => setEpoch((n) => n + 1)}
      />
    </>
  );
}
