'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MESSAGE_MAX, checkMessage } from '@/lib/siteModals';
import { WideCaret } from './WideCaret';
import styles from './SiteModals.module.sass';

// Message modal body (Dries 2026-12-22, design B): a green rectangle for the message, joined to a
// bar with the email (required) and a filled submit. Posts to /api/message/, which emails the team
// through Resend. Like the newsletter field, a bad email or a failed send blinks the box; a failed
// send also says so, since a long message is worth not losing.

type Status = 'idle' | 'sending' | 'done' | 'error';

// how long "Received, thank you!" stays before the modal closes
const CLOSE_AFTER_MS = 4000;

export default function MessageForm({ onSent }: { onSent: () => void }) {
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [nudge, setNudge] = useState(0);

  useEffect(() => {
    messageRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (status !== 'done') return;
    const timer = window.setTimeout(onSent, CLOSE_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [status, onSent]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (status === 'sending' || status === 'done') return;
    const check = checkMessage({ message, email });
    if (!check.ok) {
      setNudge((count) => count + 1);
      (check.reason === 'email' ? emailRef : messageRef).current?.focus({ preventScroll: true });
      return;
    }
    const data = new FormData(event.currentTarget);
    setStatus('sending');
    const response = await fetch('/api/message/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: check.message,
        email: check.email ?? '',
        website: String(data.get('website') ?? ''),
        page: window.location.pathname,
      }),
    }).catch(() => null);
    const result = (await response?.json().catch(() => null)) as { ok?: boolean } | null;
    if (result?.ok) {
      setStatus('done');
      return;
    }
    setStatus('error');
    setNudge((count) => count + 1);
  };

  const done = status === 'done';

  return (
    <form
      className={styles.body}
      onSubmit={submit}
      data-status={status}
      data-nudge={nudge === 0 ? undefined : nudge % 2 ? 'odd' : 'even'}
      noValidate
    >
      <p className={styles.lead}>Feedback, a tip about an event, or a venue we&rsquo;re missing.</p>
      <div className={styles.rect}>
        {done ? (
          <p className={styles.thanks} role="status">
            Received, thank you!
          </p>
        ) : (
          <>
            <textarea
              ref={messageRef}
              className={styles.textarea}
              name="message"
              aria-label="Message"
              placeholder="Your message"
              maxLength={MESSAGE_MAX}
              required
              value={message}
              onChange={(event) => {
                setMessage(event.target.value);
                if (status === 'error') setStatus('idle');
              }}
            />
            <WideCaret field={messageRef} />
            <span className={styles.count} aria-hidden="true">
              {message.length} / {MESSAGE_MAX}
            </span>
          </>
        )}
      </div>
      <div className={styles.bar}>
        <input
          ref={emailRef}
          className={styles.email}
          type="email"
          name="email"
          inputMode="email"
          autoComplete="email"
          aria-label="Email, for a reply"
          placeholder="email"
          required
          maxLength={320}
          value={email}
          readOnly={done}
          onChange={(event) => setEmail(event.target.value)}
        />
        <WideCaret field={emailRef} />
        <button className={styles.submit} type="submit" disabled={status === 'sending' || done}>
          {status === 'sending' ? 'sending' : 'submit'}
        </button>
      </div>
      {status === 'error' && (
        <p className={styles.error} role="alert">
          That didn&rsquo;t send. Please try again.
        </p>
      )}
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
