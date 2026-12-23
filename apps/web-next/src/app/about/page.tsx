import type { Metadata } from 'next';
import SiteFooter from '@/app/SiteFooter';
import { siteOrigin } from '@/lib/seo';
import AboutBoxField from './AboutBoxField';
import StaticPageHeader from './StaticPageHeader';
import styles from './page.module.sass';

// Static about page (public launch plan, 2026-12-21). Dries 2026-12-21: just a centred title
// and paragraph, with the time dividers' bobbing boxes spread around them (AboutBoxField).
// Copy by Dries (2026-12-22); the newsletter signup lives in the footer (NewsletterInline).
export const metadata: Metadata = {
  title: 'About | Kyō no Kyōto',
  description:
    'Kyō no Kyōto gathers what is on across Kyoto’s galleries, museums, temples and studios in one place.',
  alternates: { canonical: `${siteOrigin()}/about/` },
};

export default function AboutPage() {
  return (
    <>
      <StaticPageHeader />
      <main className={styles.hero}>
        <AboutBoxField />
        <div className={styles.intro}>
          <h1 className={styles.introTitle}>
            Whatever you think you know of art, set it aside in Kyoto.
          </h1>
          <p>
            Since the 8th century, artisans here have built on passed-down knowledge and
            experimentation. Their work is made for daily life as much as it is for display on
            walls. This has made Kyoto a unique place, where art is found just as easily in a flea
            market or tea house as in an art gallery. Trust your senses. Enjoy.
          </p>
          <p>
            Kyō no Kyōto is a non-profit run by a small team. Please consider a{' '}
            {/* Dries 2026-12-22: open the donation and message modals (SiteModals) */}
            <a className={styles.inlineLink} href="#donation" data-site-modal="donation">
              donation
            </a>
            , or send us{' '}
            <a className={styles.inlineLink} href="#message" data-site-modal="message">
              feedback or tips
            </a>
            .
          </p>
        </div>
        <AboutBoxField page="aboutBelow" />
      </main>
      <SiteFooter cityLabel="Kyōtō" locale="en" />
    </>
  );
}
