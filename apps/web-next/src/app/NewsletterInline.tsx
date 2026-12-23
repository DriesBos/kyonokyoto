'use client';

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { pressSpringHandlers } from '@/lib/pressSpring';
import { WideCaret } from './WideCaret';
import styles from './NewsletterInline.module.sass';

// Compact newsletter signup (Dries 2026-12-21), shared by the footer and the quarterly card.
// Posts to /api/newsletter/ like the about page form: email, consent and the honeypot. No
// checkbox here (Dries 2026-12-21): signing up from this form counts as agreeing to the US
// storage the privacy page describes, so it sends consent: true. Footer (collapsible): the
// "newsletter" label's top line drops to become the input's
// underline while the label slides to the right end and turns into "submit"; then a pulsing
// line marks the focused, empty input. Card: starts open.

type Status = 'idle' | 'sending' | 'done' | 'error';

// Same check as the API (lib/newsletter.ts isValidEmail), kept here so the client bundle doesn't
// pull in that server module.
const looksLikeEmail = (value: string) =>
  value.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

// how long "Received, thank you!" stays before the form resets (Dries 2026-12-21)
const RESET_AFTER_MS = 4000;

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export default function NewsletterInline({
  label = 'newsletter',
  collapsible = false,
  variant = 'footer',
  className,
}: {
  label?: string;
  collapsible?: boolean;
  variant?: 'footer' | 'card';
  className?: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const sizerRef = useRef<HTMLSpanElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(!collapsible);
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  // no error copy (Dries 2026-12-21): a bad address or a failed send blinks the underline
  const [nudge, setNudge] = useState(0);

  // The closed width is the label's, kept as a length so the open width can transition from it.
  useIsomorphicLayoutEffect(() => {
    const form = formRef.current;
    const sizer = sizerRef.current;
    if (!form || !sizer || !collapsible) return;
    const measure = () => form.style.setProperty('--nl-closed', `${sizer.offsetWidth}px`);
    measure();
    document.fonts?.ready.then(measure).catch(() => {});
  }, [collapsible, label]);

  // after a signup the thank-you shows for a moment, then the form starts over (the footer folds
  // back into its "newsletter" label)
  useEffect(() => {
    if (status !== 'done') return;
    const timer = window.setTimeout(() => {
      setStatus('idle');
      setEmail('');
      setNudge(0);
      if (collapsible) setOpen(false);
    }, RESET_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [status, collapsible]);

  const openForm = () => {
    setOpen(true);
    // inside the click, so phones raise the keyboard
    inputRef.current?.focus({ preventScroll: true });
  };

  const close = () => {
    if (!collapsible || status === 'done') return;
    setOpen(false);
    setNudge(0);
    setStatus('idle');
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!open || status === 'sending' || status === 'done') return;
    const value = email.trim();
    // an empty field just stays ready for typing
    if (!value) {
      inputRef.current?.focus({ preventScroll: true });
      return;
    }
    if (!looksLikeEmail(value)) {
      setNudge((count) => count + 1);
      inputRef.current?.focus({ preventScroll: true });
      return;
    }
    const data = new FormData(event.currentTarget);
    setStatus('sending');
    const response = await fetch('/api/newsletter/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: value,
        consent: true,
        website: String(data.get('website') ?? ''),
      }),
    }).catch(() => null);
    const result = (await response?.json().catch(() => null)) as {
      ok?: boolean;
      reason?: string;
    } | null;
    if (result?.ok) {
      setStatus('done');
      return;
    }
    setStatus('error');
    setNudge((count) => count + 1);
    inputRef.current?.focus({ preventScroll: true });
  };

  const empty = email.length === 0;

  return (
    <form
      ref={formRef}
      className={`${styles.root}${className ? ` ${className}` : ''}`}
      data-variant={variant}
      data-collapsible={collapsible || undefined}
      data-open={open || undefined}
      data-empty={empty || undefined}
      data-typing={!empty || undefined}
      data-status={status}
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !collapsible) return;
        close();
        actionRef.current?.focus({ preventScroll: true });
      }}
      onBlur={(event) => {
        // leaving an empty field folds the footer form back into its label
        if (formRef.current?.contains(event.relatedTarget as Node | null)) return;
        if (empty) close();
      }}
      noValidate
    >
      {/* in flow, invisible: gives the closed form its label's width and the line's height */}
      <span ref={sizerRef} className={styles.sizer} aria-hidden="true">
        {collapsible ? label : 'submit'}
      </span>
      <span
        className={styles.line}
        aria-hidden="true"
        // alternates so each nudge restarts the blink
        data-nudge={nudge === 0 ? undefined : nudge % 2 ? 'odd' : 'even'}
      />
      <input
        ref={inputRef}
        className={styles.input}
        type="email"
        name="email"
        inputMode="email"
        autoComplete="email"
        aria-label="Email address"
        aria-invalid={nudge > 0 || undefined}
        maxLength={320}
        required
        value={email}
        tabIndex={open ? undefined : -1}
        readOnly={status === 'done'}
        onChange={(event) => {
          setEmail(event.target.value);
          if (status === 'error') setStatus('idle');
          setNudge(0);
        }}
      />
      <span className={styles.caret} aria-hidden="true" />
      {/* typed text gets the wide caret; the empty field keeps its pulsing line */}
      <WideCaret field={inputRef} off={empty} />
      <span className={styles.thanks} role="status">
        {status === 'done' ? 'Received, thank you!' : ''}
      </span>
      <button
        ref={actionRef}
        className={styles.action}
        type={open ? 'submit' : 'button'}
        aria-expanded={collapsible ? open : undefined}
        disabled={status === 'sending' || status === 'done'}
        onClick={(event) => {
          if (open) return;
          event.preventDefault();
          openForm();
        }}
        {...pressSpringHandlers}
      >
        <span className={styles.actionClosed}>{label}</span>
        <span className={styles.actionOpen}>{status === 'sending' ? 'sending' : 'submit'}</span>
      </button>
      {/* honeypot: hidden from people, bots fill it */}
      <input
        className={styles.honeypot}
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
      />
    </form>
  );
}
