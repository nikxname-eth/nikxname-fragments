import { useEffect, useState } from 'react';
import { banner, bannerLink, bannerVisibleAtBuild, torontoToday } from '../lib/content';

export function SiteBanner() {
  const showAtBuild = bannerVisibleAtBuild();
  const [show, setShow] = useState(showAtBuild);

  useEffect(() => {
    if (!showAtBuild) return;
    if (banner.endsAt !== '' && torontoToday() > banner.endsAt) setShow(false);
  }, [showAtBuild]);

  if (!show || banner.text === '') return null;

  const text = banner.text;
  const body = (
    <>
      <span className="ex-nav-live-dot" aria-hidden="true" />
      <span className="ex-site-banner-text">{text}</span>
    </>
  );

  if (!bannerLink) {
    return (
      <span className="ex-nav-live is-quiet ex-site-banner" title={text}>
        {body}
      </span>
    );
  }

  if (bannerLink.startsWith('/')) {
    return (
      <a className="ex-nav-live is-quiet ex-site-banner" href={bannerLink} title={text}>
        {body}
      </a>
    );
  }

  return (
    <a
      className="ex-nav-live is-quiet ex-site-banner"
      href={bannerLink}
      title={text}
      target="_blank"
      rel="noopener noreferrer"
    >
      {body}
    </a>
  );
}
