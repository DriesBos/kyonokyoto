'use client';

import { useEffect, useRef, useState } from 'react';
import {
  DONATION_CURRENCY,
  DONATION_DEFAULT,
  DONATION_MAX,
  DONATION_MIN,
  DONATION_PRESETS,
  donationYen,
  formatYen,
} from '@/lib/siteModals';
import { loadStripe, type StripeElements, type StripeExpressCheckout } from '@/lib/stripeJs';
import styles from './SiteModals.module.sass';

// Donation modal body (Dries 2026-12-22), the Komorebi Reader flow: pick ¥500 / ¥1,000 / ¥3,000
// or another amount, then Apple Pay or Google Pay (Stripe Express Checkout, deferred
// PaymentIntent) or "pay by card" (Stripe's hosted Checkout, back to #donation-thanks).

type Choice = (typeof DONATION_PRESETS)[number] | 'other';
type Wallets = 'loading' | 'ready' | 'none';

const post = async <T,>(body: unknown) => {
  const response = await fetch('/api/donation/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => null);
  return ((await response?.json().catch(() => null)) ?? {}) as T & { ok?: boolean };
};

export default function DonationForm({ thanks: initialThanks }: { thanks: boolean }) {
  const [choice, setChoice] = useState<Choice>(DONATION_DEFAULT);
  const [other, setOther] = useState('');
  // undefined while loading; null when Stripe isn't configured
  const [publishableKey, setPublishableKey] = useState<string | null | undefined>(undefined);
  const [wallets, setWallets] = useState<Wallets>('loading');
  const [error, setError] = useState<string | null>(null);
  const [thanks, setThanks] = useState(initialThanks);
  const [redirecting, setRedirecting] = useState(false);

  const walletRef = useRef<HTMLDivElement>(null);
  const otherRef = useRef<HTMLInputElement>(null);
  const elementsRef = useRef<StripeElements | null>(null);
  const yen = choice === 'other' ? donationYen(other) : choice;
  const yenRef = useRef<number | null>(yen);

  // keep the wallet sheet's amount in step with the choice
  useEffect(() => {
    yenRef.current = yen;
    if (yen) elementsRef.current?.update({ amount: yen });
  }, [yen]);

  useEffect(() => {
    if (thanks) return;
    let cancelled = false;
    fetch('/api/donation/')
      .then((response) => response.json())
      .then((data: { publishableKey?: string | null }) => {
        if (!cancelled) setPublishableKey(data.publishableKey ?? null);
      })
      .catch(() => !cancelled && setPublishableKey(null));
    return () => {
      cancelled = true;
    };
  }, [thanks]);

  useEffect(() => {
    if (!publishableKey || thanks) return;
    let cancelled = false;
    let express: StripeExpressCheckout | null = null;
    loadStripe(publishableKey)
      .then((stripe) => {
        const target = walletRef.current;
        if (cancelled || !target) return;
        const elements = stripe.elements({
          mode: 'payment',
          amount: yenRef.current ?? DONATION_DEFAULT,
          currency: DONATION_CURRENCY,
          // must match the PaymentIntent the server creates (lib/stripeServer.ts)
          allowedPaymentMethodTypes: ['card'],
        });
        elementsRef.current = elements;
        express = elements.create('expressCheckout', {
          buttonHeight: 44,
          buttonType: { applePay: 'donate', googlePay: 'donate' },
          buttonTheme: { applePay: 'black', googlePay: 'black' },
          // maxRows 0 (no limit): Endive only allows overflow 'never' with it
          layout: { maxColumns: 1, maxRows: 0, overflow: 'never' },
          paymentMethods: {
            applePay: 'auto',
            googlePay: 'auto',
            link: 'never',
            paypal: 'never',
            amazonPay: 'never',
            klarna: 'never',
          },
        });
        express.on('ready', (event) => {
          const any = Object.values(event.availablePaymentMethods ?? {}).some(Boolean);
          setWallets(any ? 'ready' : 'none');
        });
        express.on('confirm', (event) => {
          void (async () => {
            const amount = yenRef.current;
            if (!amount) {
              event.paymentFailed?.({ reason: 'fail' });
              setError(
                `Choose an amount from ${formatYen(DONATION_MIN)} to ${formatYen(DONATION_MAX)}.`,
              );
              return;
            }
            setError(null);
            const { error: submitError } = await elements.submit();
            if (submitError) {
              event.paymentFailed?.({ reason: 'fail' });
              setError(submitError.message ?? 'The payment didn’t go through.');
              return;
            }
            const { clientSecret } = await post<{ clientSecret?: string }>({
              amount,
              method: 'wallet',
            });
            if (!clientSecret) {
              event.paymentFailed?.({ reason: 'fail' });
              setError('The payment couldn’t start. Please try again.');
              return;
            }
            const { error: payError } = await stripe.confirmPayment({
              elements,
              clientSecret,
              // only for methods that redirect
              confirmParams: {
                return_url: `${window.location.origin}${window.location.pathname}#donation-thanks`,
              },
              redirect: 'if_required',
            });
            if (payError) {
              setError(payError.message ?? 'The payment didn’t go through.');
              return;
            }
            setThanks(true);
          })();
        });
        express.mount(target);
      })
      .catch(() => !cancelled && setWallets('none'));
    return () => {
      cancelled = true;
      express?.destroy();
      elementsRef.current = null;
    };
  }, [publishableKey, thanks]);

  const payByCard = async () => {
    if (!yen) {
      setError(`Choose an amount from ${formatYen(DONATION_MIN)} to ${formatYen(DONATION_MAX)}.`);
      otherRef.current?.focus({ preventScroll: true });
      return;
    }
    setError(null);
    setRedirecting(true);
    const { url } = await post<{ url?: string }>({
      amount: yen,
      method: 'card',
      path: window.location.pathname,
    });
    if (url) {
      window.location.assign(url);
      return;
    }
    setRedirecting(false);
    setError('The payment couldn’t start. Please try again.');
  };

  if (thanks) {
    return (
      <div className={styles.body} role="status">
        <p className={styles.lead}>Thank you! Your donation keeps Kyō no Kyōto running.</p>
      </div>
    );
  }

  return (
    <div className={styles.body}>
      <p className={styles.lead}>
        Kyō no Kyōto is free and ad-free. A one-time gift keeps the bots running and the listings
        fresh.
      </p>
      <div className={styles.amounts} role="group" aria-label="Amount">
        {[...DONATION_PRESETS, 'other' as const].map((option) => (
          <button
            key={option}
            className={styles.amount}
            type="button"
            aria-pressed={option === choice}
            onClick={() => {
              setChoice(option);
              setError(null);
              if (option === 'other') window.setTimeout(() => otherRef.current?.focus(), 0);
            }}
          >
            {option === 'other' ? 'other' : formatYen(option)}
          </button>
        ))}
      </div>
      {choice === 'other' && (
        <label className={styles.other}>
          <span aria-hidden="true">¥</span>
          <input
            ref={otherRef}
            inputMode="numeric"
            value={other}
            placeholder="2,000"
            aria-label={`Amount in yen, ${formatYen(DONATION_MIN)} to ${formatYen(DONATION_MAX)}`}
            onChange={(event) => {
              setOther(event.target.value);
              setError(null);
            }}
          />
        </label>
      )}
      {publishableKey === null ? (
        <p className={styles.error}>Donations aren&rsquo;t set up yet.</p>
      ) : (
        <div className={styles.pay} data-disabled={!yen || undefined}>
          <div
            ref={walletRef}
            className={styles.wallet}
            aria-busy={wallets === 'loading'}
            hidden={wallets === 'none'}
          />
          <button
            className={styles.card}
            type="button"
            disabled={redirecting || publishableKey === undefined}
            onClick={payByCard}
          >
            <span>{redirecting ? 'opening Stripe' : 'pay by card'}</span>
            <svg viewBox="0 0 28 10" aria-hidden="true">
              <path d="M0 5h26M21 1l4 4-4 4" />
            </svg>
          </button>
        </div>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
