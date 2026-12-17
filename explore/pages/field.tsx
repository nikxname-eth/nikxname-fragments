import { useEffect, useMemo, useState } from 'react';
import Head from 'next/head';
import { ArrangeWall } from '../components/ArrangeWall';
import { PrintInbox } from '../components/PrintInbox';
import { exploreCatalogue } from '../lib/gardenWorks';
import { useAfterglowUnlocked, useReleaseTick } from '../lib/afterglowLock';

/** Private mobile hang. The door is the link, not this page. */
export default function FieldPage() {
  const afterglowOpen = useAfterglowUnlocked();
  const releaseTick = useReleaseTick();
  const catalogue = useMemo(() => exploreCatalogue(), [afterglowOpen, releaseTick]);
  const [epoch, setEpoch] = useState(0);
  const [manifestHref, setManifestHref] = useState('');
  const [mailSlot, setMailSlot] = useState<HTMLSpanElement | null>(null);

  useEffect(() => {
    setManifestHref('/api/field-manifest?p=' + encodeURIComponent(location.pathname));
  }, []);

  return (
    <>
      <Head>
        <title>Field</title>
        <meta name="robots" content="noindex,nofollow,noarchive" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Field" />
        {manifestHref ? <link rel="manifest" href={manifestHref} /> : null}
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
        headerExtra={
          <>
            <span className="ex-arrange-sep" aria-hidden="true">
              |
            </span>
            <span className="ex-print-mail-slot" ref={setMailSlot} />
          </>
        }
      />
      <PrintInbox works={catalogue} slot={mailSlot} />
    </>
  );
}
