import Link from 'next/link';
import BackLink from '@/app/BackLink';
import Wordmark from '@/app/header/Wordmark';
import { routePathFor } from '@/lib/routeState';
import styles from './page.module.sass';

// Header of the static pages (/about/, /privacy/): the wordmark, and a back link to Kyoto that
// stays fixed in the top-right corner while the page scrolls (Dries 2026-12-21).
export default function StaticPageHeader() {
  const home = routePathFor({ city: 'kyoto', locale: 'en' });
  return (
    <header className={`${styles.header} ${styles.headerRow}`}>
      <Link className={styles.logo} href={home} aria-label="Kyō-no-Kyōto home">
        <Wordmark label="Kyō-no-Kyōto" />
      </Link>
      {/* back to where the reader was, or to Kyoto when the page was opened directly */}
      <BackLink className={styles.back} href={home} toLatest>
        <svg viewBox="0 0 48 16" aria-hidden="true" focusable="false">
          <path d="M47 8H2M9 1L2 8l7 7" />
        </svg>
        <span>back</span>
      </BackLink>
    </header>
  );
}
