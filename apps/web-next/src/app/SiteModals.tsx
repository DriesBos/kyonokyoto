'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CONTACT_EMAIL, PRIVACY_HREF } from '@/lib/siteLinks';
import { modalFromHash, type SiteModalId } from '@/lib/siteModals';
import DonationForm from './DonationForm';
import MessageForm from './MessageForm';
import styles from './SiteModals.module.sass';

// Donation and message modals (Dries 2026-12-22): centred, blocky, the page background, a title
// and a close cross; on phones they sit at the bottom. One native <dialog> (focus trap, Escape,
// top layer) mounted by the footer, so every page with a footer can open them. Any element with
// data-site-modal="donation|message" opens one (the about text, the footer links), and
// /about/#donation, #message and #donation-thanks (Stripe Checkout's return) open one on load.
// Nothing inside renders until a modal opens, so Stripe.js only loads for a donation.

const TITLES: Record<SiteModalId, string> = { donation: 'Donation', message: 'Message' };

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
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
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
              'Payments go through Stripe. We never see your card details.'
            ) : (
              <>
                Sent by email to our team. See <a href={PRIVACY_HREF}>privacy</a>. Or write to{' '}
                <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
              </>
            )}
          </p>
        </div>
      )}
    </dialog>
  );
}
