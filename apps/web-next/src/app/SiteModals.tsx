'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CONTACT_EMAIL, PRIVACY_HREF } from '@/lib/siteLinks';
import { modalFromHash, type SiteModalId } from '@/lib/siteModals';
import DonationForm from './DonationForm';
import MessageForm from './MessageForm';
import styles from './SiteModals.module.sass';

// Donation and message modals (Dries 2026-12-22): centred, blocky, the page background, a title
// and a close cross, centred on every screen. One native <dialog> (focus trap, Escape,
// top layer) mounted by the footer, so every page with a footer can open them. Any element with
// data-site-modal="donation|message" opens one (the about text, the footer links), and
// /about/#donation, #message and #donation-thanks (Stripe Checkout's return) open one on load.
// Nothing inside renders until a modal opens, so Stripe.js only loads for a donation.

const TITLES: Record<SiteModalId, string> = { donation: 'Donation', message: 'Send a message' };

type Open = { id: SiteModalId; thanks: boolean };

export default function SiteModals() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState<Open | null>(null);

  useEffect(() => {
    const fromHash = modalFromHash(window.location.hash);
    if (fromHash) setOpen(fromHash);
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey) return;
      const trigger = (event.target as Element | null)?.closest<HTMLElement>('[data-site-modal]');
      const id = trigger?.dataset.siteModal;
      if (id !== 'donation' && id !== 'message') return;
      event.preventDefault();
      openerRef.current = trigger ?? null;
      setOpen({ id, thanks: false });
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // focus the box itself, not the close cross: iOS showed the cross's keyboard outline on
      // every open (Dries 2026-12-23). Tab still reaches the cross first.
      dialog.focus({ preventScroll: true });
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Centred on every screen (Dries 2026-12-23). On phones the keyboard covers the bottom of the
  // page without resizing it, so while open the box is centred in what stays visible.
  useEffect(() => {
    const dialog = dialogRef.current;
    const view = window.visualViewport;
    if (!open || !dialog || !view) return;
    const fit = () => {
      const below = window.innerHeight - view.offsetTop - view.height;
      dialog.style.setProperty('--view-top', `${Math.max(0, view.offsetTop)}px`);
      dialog.style.setProperty('--view-bottom', `${Math.max(0, below)}px`);
      dialog.style.setProperty('--view-height', `${view.height}px`);
    };
    fit();
    view.addEventListener('resize', fit);
    view.addEventListener('scroll', fit);
    return () => {
      view.removeEventListener('resize', fit);
      view.removeEventListener('scroll', fit);
      for (const name of ['--view-top', '--view-bottom', '--view-height']) {
        dialog.style.removeProperty(name);
      }
    };
  }, [open]);

  const close = useCallback(() => setOpen(null), []);

  // after closing: drop a modal hash from the URL (in place) and give focus back to the link
  const onClosed = () => {
    setOpen(null);
    if (modalFromHash(window.location.hash)) {
      const { pathname, search } = window.location;
      window.history.replaceState(window.history.state, '', `${pathname}${search}`);
    }
    openerRef.current?.focus({ preventScroll: true });
    openerRef.current = null;
  };

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby="site-modal-title"
      tabIndex={-1}
      onClose={onClosed}
      // a click on the backdrop (the dialog box itself, outside its content) closes it
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      {open && (
        <div className={styles.panel}>
          <div className={styles.head}>
            <h2 id="site-modal-title" className={styles.title}>
              {TITLES[open.id]}
            </h2>
            <button className={styles.close} type="button" aria-label="Close" onClick={close}>
              <svg viewBox="0 0 14 14" aria-hidden="true">
                <path d="M1 1l12 12M13 1L1 13" />
              </svg>
            </button>
          </div>
          {open.id === 'donation' ? (
            <DonationForm thanks={open.thanks} />
          ) : (
            <MessageForm onSent={close} />
          )}
          <p className={styles.meta}>
            {open.id === 'donation' ? (
              'Payments are handled through Stripe.'
            ) : (
              <>
                See <a href={PRIVACY_HREF}>privacy</a>, or email{' '}
                <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
              </>
            )}
          </p>
        </div>
      )}
    </dialog>
  );
}
