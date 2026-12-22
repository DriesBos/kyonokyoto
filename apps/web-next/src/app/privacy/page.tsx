import type { Metadata } from 'next';
import SiteFooter from '@/app/SiteFooter';
import { siteOrigin } from '@/lib/seo';
import { CONTACT_EMAIL } from '@/lib/siteLinks';
import AboutBoxField from '../about/AboutBoxField';
import StaticPageHeader from '../about/StaticPageHeader';
import styles from '../about/page.module.sass';

// Privacy policy under Japanese law (Dries 2026-12-21): APPI purposes of use and the overseas
// transfer of newsletter emails, plus the Telecommunications Business Act notice of data sent to
// third parties (external transmission). Draft: keep in step with what the site actually loads.
export const metadata: Metadata = {
  title: 'Privacy | Kyō no Kyōto',
  description: 'What Kyō no Kyōto collects, why, and who receives it.',
  alternates: { canonical: `${siteOrigin()}/privacy/` },
};

const recipients = [
  {
    name: 'Google Analytics (Google LLC)',
    data: 'pages visited, referrer, device and browser type, approximate location, a cookie ID',
    purpose: 'counting visits and seeing which pages are used, to improve the site',
    policy: 'https://policies.google.com/privacy',
  },
  {
    name: 'Google Maps (Google LLC)',
    data: 'IP address, device and browser type, map area viewed',
    purpose: 'showing the map, only when you open it',
    policy: 'https://policies.google.com/privacy',
  },
  {
    name: 'YouTube (Google LLC)',
    data: 'IP address, device and browser type',
    purpose: 'playing videos that venues add to their events (privacy-enhanced mode)',
    policy: 'https://policies.google.com/privacy',
  },
  {
    name: 'Stripe (Stripe, Inc.)',
    data: 'IP address, device and browser type, and the payment details you enter',
    purpose: 'taking a donation, only when you open the donation window',
    policy: 'https://stripe.com/privacy',
  },
];

export default function PrivacyPage() {
  return (
    <>
      <StaticPageHeader />
      <main className={styles.page}>
        <AboutBoxField page="privacy" />
        <div className={styles.column}>
          <h1 className={styles.pageTitle}>Privacy</h1>
          <p>
            This page explains what Kyō no Kyōto collects, why, and who receives it, under Japan’s
            Act on the Protection of Personal Information and the Telecommunications Business Act.
          </p>

          <h2 className={styles.heading}>What the site keeps on your device</h2>
          <p>
            Your city, language, grid size and starred events are saved in your own browser so the
            site remembers them. They are never sent to us.
          </p>

          <h2 className={styles.heading}>Newsletter</h2>
          <p>
            If you sign up, we keep your email address to send you the Kyō no Kyōto journal, and for
            nothing else. It is stored by Resend, Inc. in the United States, which you agree to when
            signing up. The United States has no federal law equivalent to Japan’s Act on the
            Protection of Personal Information; Resend protects the data under its own{' '}
            <a
              href="https://resend.com/legal/privacy-policy"
              target="_blank"
              rel="noopener noreferrer"
            >
              privacy policy
            </a>
            . You can unsubscribe from any issue, or ask us to delete your address.
          </p>

          {/* Dries 2026-12-22: the message and donation modals (SiteModals) */}
          <h2 className={styles.heading}>Messages</h2>
          <p>
            When you send us a message, we receive what you wrote and, if you add it, your email
            address, only to read your feedback and reply. The message is delivered by email through
            Resend, Inc. in the United States, which you agree to when sending it, and is not kept
            on the site. You can ask us to delete our copy at any time.
          </p>

          <h2 className={styles.heading}>Donations</h2>
          <p>
            Donations are handled by Stripe, Inc. (United States). Your card or wallet details go
            straight to Stripe and never reach us; we only see the amount, the date and what Stripe
            shows in its dashboard (such as your name and email). Stripe processes this under its
            own{' '}
            <a href="https://stripe.com/privacy" target="_blank" rel="noopener noreferrer">
              privacy policy
            </a>
            .
          </p>

          <h2 className={styles.heading}>Information sent to other services</h2>
          <p>When you use the site, your browser sends the following to these services:</p>
          <ul className={styles.list}>
            {recipients.map((recipient) => (
              <li key={recipient.name}>
                <strong>{recipient.name}</strong>: {recipient.data}. Purpose: {recipient.purpose}.{' '}
                <a href={recipient.policy} target="_blank" rel="noopener noreferrer">
                  Privacy policy
                </a>
                .
              </li>
            ))}
          </ul>
          <p>
            You can stop Google Analytics with Google’s{' '}
            <a
              href="https://tools.google.com/dlpage/gaoptout"
              target="_blank"
              rel="noopener noreferrer"
            >
              opt-out add-on
            </a>{' '}
            or by blocking cookies in your browser.
          </p>

          <h2 className={styles.heading}>How listings are gathered</h2>
          <p>
            We run bots privately to collect publicly available information from venue websites.
            Listings may be edited by our team or by AI models.
          </p>

          <h2 className={styles.heading}>Questions and requests</h2>
          <p>
            To see, correct or delete your information, or with any question, write to{' '}
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
          </p>
          <p>Last updated: 21 December 2026.</p>
        </div>
      </main>
      <SiteFooter cityLabel="Kyōtō" locale="en" />
    </>
  );
}
