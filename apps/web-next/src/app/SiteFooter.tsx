'use client';

import { useEffect, useRef, useState } from 'react';
import { uiText, type AppLocale } from '@/lib/i18n';
import { pressSpringHandlers } from '@/lib/pressSpring';
import { ABOUT_HREF, INSTAGRAM_URL, PRIVACY_HREF } from '@/lib/siteLinks';
import NewsletterInline from './NewsletterInline';
import SiteModals from './SiteModals';
import styles from './SiteFooter.module.sass';

// The site's long arrow. "right" turns the same shape a quarter turn (donation button).
// "up" (footer scroll-up) draws the head at a fixed size and lets the shaft run the full height
// of the box, so the arrow can grow with the footer's lines without stretching the head.
export function ArrowLong({ direction = 'up' }: { direction?: 'up' | 'right' }) {
  if (direction === 'right') {
    return (
      <svg className={styles.arrowRight} viewBox="0 0 50 25" fill="none" aria-hidden="true">
        <path
          transform="matrix(0 1 -1 0 50 0)"
          fillRule="evenodd"
          clipRule="evenodd"
          d="M11.5024 50.02L11.5028 3.82202L1.9113 13.4239L0.500055 12.0109L11.0888 1.40902L11.0875 1.40756L12.4932 5.34058e-05L12.4948 0.00201797L12.4956 5.34058e-05L13.9068 1.41309L13.9068 1.41502L24.4888 12.0108L23.0831 13.4183L13.4988 3.82202L13.4982 50.02H11.5024Z"
          fill="currentColor"
        />
      </svg>
    );
  }
  // Same geometry as the right arrow at 0.96px per unit (24px wide): head paths, then a
  // 1.92px shaft from just under the tip to well past the bottom (clipped by .arrow).
  return (
    <svg className={styles.arrow} fill="none" aria-hidden="true">
      <svg width="24" height="13" viewBox="0 0 25 13.5" overflow="visible">
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M11.5028 3.82202L1.9113 13.4239L0.500055 12.0109L11.0888 1.40902L11.0875 1.40756L12.4932 5.34058e-05L12.4948 0.00201797L12.4956 5.34058e-05L13.9068 1.41309L13.9068 1.41502L24.4888 12.0108L23.0831 13.4183L13.4988 3.82202Z"
          fill="currentColor"
        />
      </svg>
      <rect x="11.042" y="2" width="1.916" height="100%" fill="currentColor" />
    </svg>
  );
}

export default function SiteFooter({
  className,
  compact = false,
  cityLabel = 'Kyōtō',
  locale = 'en',
}: {
  className?: string;
  compact?: boolean;
  cityLabel?: string;
  locale?: AppLocale;
}) {
  const scrollTopRef = useRef<HTMLButtonElement>(null);
  // The scroll-up arrow only shows when its scroller (the events panel, or the page when the
  // panel does not scroll) overflows; short pages such as a venue with few events have nothing
  // to scroll back to. Rechecked on resize, content size changes and map layout updates.
  const [canScroll, setCanScroll] = useState(true);

  useEffect(() => {
    const button = scrollTopRef.current;
    if (!button) return;
    const events = button.closest<HTMLElement>('[data-events-section]');
    const root = document.documentElement;
    let frame = 0;
    const check = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const overflows = (element: HTMLElement) => element.scrollHeight > element.clientHeight + 1;
        setCanScroll((events !== null && overflows(events)) || overflows(root));
      });
    };
    const observer = new ResizeObserver(check);
    for (const element of [root, document.body, events, ...(events ? events.children : [])]) {
      if (element) observer.observe(element);
    }
    window.addEventListener('resize', check);
    document.addEventListener('map-layout:updated', check);
    check();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', check);
      document.removeEventListener('map-layout:updated', check);
    };
  }, []);

  return (
    <footer
      className={`${styles.footer}${className ? ` ${className}` : ''}`}
      data-site-footer
      data-compact={compact || undefined}
    >
      {/* Dries 2026-12-21/23: two halves. Left: the site links on three rows. Right, from 50%:
          "Site by Dries Bos" on the bottom line, "Enjoy Kyōtō Culture." from 75%, then the scroll-up arrow
          at the right edge, as tall as the footer content. Phones stack links, credit, slogan,
          with the arrow at the right as tall as the stack (SiteFooter.module.sass). */}
      <div className={styles.content}>
        <div className={styles.half}>
          {/* English labels in every locale, like the header */}
          {/* Dries 2026-12-23: three rows on every width: about / instagram, newsletter /
              donation, feedback, privacy */}
          <nav className={styles.links} aria-label="site">
            <span className={styles.row}>
              <a href={ABOUT_HREF} {...pressSpringHandlers}>
                about
              </a>
            </span>
            <span className={styles.row}>
              <a
                href={INSTAGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                {...pressSpringHandlers}
              >
                instagram
              </a>
              {/* Dries 2026-12-21: opens in place into the signup field (NewsletterInline) */}
              <NewsletterInline collapsible label="newsletter" className={styles.newsletter} />
            </span>
            <span className={styles.row}>
              {/* Dries 2026-12-22: open the donation and message modals (SiteModals) */}
              <a href="#donation" data-site-modal="donation" {...pressSpringHandlers}>
                donation
              </a>
              <a href="#message" data-site-modal="message" {...pressSpringHandlers}>
                feedback
              </a>
              <a href={PRIVACY_HREF} {...pressSpringHandlers}>
                privacy
              </a>
            </span>
          </nav>
        </div>
        <div className={`${styles.half} ${styles.end}`}>
          <p className={styles.note}>
            <span className={styles.credit}>
              {uiText[locale].siteBy}{' '}
              <a
                href="https://driesbos.com"
                target="_blank"
                rel="noopener noreferrer"
                {...pressSpringHandlers}
              >
                Dries Bos
              </a>
            </span>{' '}
            <span className={styles.slogan}>{uiText[locale].enjoyCulture(cityLabel)}.</span>
          </p>
          <button
            ref={scrollTopRef}
            className={styles.scrollTop}
            type="button"
            data-no-scroll={canScroll ? undefined : true}
            {...pressSpringHandlers}
            aria-label={uiText[locale].scrollTop}
            onClick={(event) => {
              const events = event.currentTarget.closest<HTMLElement>('[data-events-section]');
              if (events && events.scrollHeight > events.clientHeight) {
                events.scrollTo({ top: 0, behavior: 'smooth' });
              } else {
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }}
          >
            <ArrowLong />
          </button>
        </div>
      </div>
      <SiteModals />
    </footer>
  );
}
