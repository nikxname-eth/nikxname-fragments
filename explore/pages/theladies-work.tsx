import Head from 'next/head';
import { LadiesRooms } from '../components/LadiesRooms';

/** Private hang for The Ladies. The address is the door. */
export default function TheLadiesWorkPage() {
  return (
    <>
      <Head>
        <title>Nikxname · Digital paintings</title>
        <meta name="robots" content="noindex,nofollow,noarchive" />
        <meta name="googlebot" content="noindex,nofollow,noarchive" />
      </Head>
      <LadiesRooms />
    </>
  );
}
