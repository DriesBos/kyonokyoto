'use client';

import { useState, type FormEvent } from 'react';
import GeneralButton from '@/app/GeneralButton';
import styles from './page.module.sass';

type Status = 'idle' | 'sending' | 'done' | 'error';

const ERRORS: Record<string, string> = {
  email: 'Please check your email address.',
  consent: 'Please tick the box to agree first.',
};

export default function NewsletterForm() {
  const [status, setStatus] = useState<Status>('idle');
  const [message, setMessage] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setStatus('sending');
    setMessage('');
    const response = await fetch('/api/newsletter/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: String(data.get('email') ?? ''),
        consent: data.get('consent') === 'on',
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
    setMessage(ERRORS[result?.reason ?? ''] ?? 'Something went wrong. Please try again later.');
  };

  if (status === 'done') {
    return (
      <p className={styles.formNote} role="status">
        Thank you. You’re on the list for the next journal.
      </p>
    );
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <label className={styles.field}>
        <span>Email</span>
        <input type="email" name="email" autoComplete="email" required maxLength={320} />
      </label>
      {/* honeypot: hidden from people, bots fill it */}
      <input
        className={styles.honeypot}
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
      />
      <label className={styles.consent}>
        <input type="checkbox" name="consent" required />
        <span>
          I agree that my email address is stored by Resend, a service based in the United States,
          to send me the Kyō no Kyōto journal. US privacy rules differ from Japan’s. Unsubscribe
          anytime from any issue.
        </span>
      </label>
      <GeneralButton
        type="submit"
        verticalPadding="full"
        label={status === 'sending' ? 'sending' : 'sign up'}
        disabled={status === 'sending'}
      />
      {message && (
        <p className={styles.formNote} role="alert">
          {message}
        </p>
      )}
    </form>
  );
}
