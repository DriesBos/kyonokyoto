'use client';

import { useEffect, useRef, useState } from 'react';
import {
  DONATION_CURRENCIES,
  DONATION_CURRENCY_ORDER,
  donationAmount,
  formatDonation,
  isDonationCurrency,
  toStripeAmount,
  type DonationCurrency,
} from '@/lib/siteModals';
import { loadStripe, type StripeElements, type StripeExpressCheckout } from '@/lib/stripeJs';
import { ArrowLong } from './SiteFooter';
import { WideCaret } from './WideCaret';
import styles from './SiteModals.module.sass';

// Donation modal body (Dries 2026-12-22), the Komorebi Reader flow: pick one of three amounts or
// another amount in yen, euro or dollars (by country, with a ¥ € $ switch; 2026-12-23), then
// Apple Pay or Google Pay (Stripe Express Checkout, deferred
// PaymentIntent) or "pay by card" (Stripe's hosted Checkout, back to #donation-thanks).

type Choice = number | 'other';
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
  // yen until the country lookup answers (most visitors are in Japan)
  const [currency, setCurrency] = useState<DonationCurrency>('jpy');
  const [choice, setChoice] = useState<Choice>(DONATION_CURRENCIES.jpy.default);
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
  const rules = DONATION_CURRENCIES[currency];
  const amount = choice === 'other' ? donationAmount(other, currency) : choice;
  const amountRef = useRef<number | null>(amount);
  const currencyRef = useRef<DonationCurrency>(currency);
  // a currency the visitor picked wins over the country lookup, however late it answers
  const pickedRef = useRef(false);
  const rangeError = `Choose an amount from ${formatDonation(rules.min, currency)} to ${formatDonation(rules.max, currency)}.`;

  // keep the wallet sheet's amount and currency in step with the choice
  useEffect(() => {
    amountRef.current = amount;
    currencyRef.current = currency;
    if (amount) elementsRef.current?.update({ amount: toStripeAmount(amount, currency), currency });
  }, [amount, currency]);

  const pickCurrency = (next: DonationCurrency) => {
    setCurrency(next);
    // round amounts differ per currency, so start again from that currency's default
    setChoice(DONATION_CURRENCIES[next].default);
    setOther('');
    setError(null);
  };

  useEffect(() => {
    if (thanks) return;
    let cancelled = false;
    fetch('/api/donation/')
      .then((response) => response.json())
      .then((data: { publishableKey?: string | null; currency?: unknown }) => {
        if (cancelled) return;
        setPublishableKey(data.publishableKey ?? null);
        if (isDonationCurrency(data.currency) && !pickedRef.current) pickCurrency(data.currency);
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
          amount: toStripeAmount(
            amountRef.current ?? DONATION_CURRENCIES[currencyRef.current].default,
            currencyRef.current,
          ),
          currency: currencyRef.current,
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
            const amount = amountRef.current;
            const currency = currencyRef.current;
            if (!amount) {
              event.paymentFailed?.({ reason: 'fail' });
              setError('Choose an amount first.');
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
              currency,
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
    if (!amount) {
      setError(rangeError);
      otherRef.current?.focus({ preventScroll: true });
      return;
    }
    setError(null);
    setRedirecting(true);
    const { url } = await post<{ url?: string }>({
      amount,
      currency,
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
        Kyō no Kyōto is free and ad-free. Your gift will help maintain the site.
      </p>
      <div className={styles.currencies} role="group" aria-label="Currency">
        {DONATION_CURRENCY_ORDER.map((option) => (
          <button
            key={option}
            className={styles.currency}
            type="button"
            aria-pressed={option === currency}
            aria-label={option.toUpperCase()}
            onClick={() => {
              pickedRef.current = true;
              if (option !== currency) pickCurrency(option);
            }}
          >
            {DONATION_CURRENCIES[option].symbol}
          </button>
        ))}
      </div>
      <div className={styles.amounts} role="group" aria-label="Amount">
        {[...rules.presets, 'other' as const].map((option) => (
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
            {option === 'other' ? 'other' : formatDonation(option, currency)}
          </button>
        ))}
      </div>
      {choice === 'other' && (
        <label className={styles.other}>
          <span aria-hidden="true">{rules.symbol}</span>
          <input
            ref={otherRef}
            inputMode={rules.minor > 1 ? 'decimal' : 'numeric'}
            value={other}
            placeholder={currency === 'jpy' ? '2,000' : '15'}
            aria-label={`Amount in ${currency.toUpperCase()}, ${formatDonation(rules.min, currency)} to ${formatDonation(rules.max, currency)}`}
            onChange={(event) => {
              setOther(event.target.value);
              setError(null);
            }}
          />
          <WideCaret field={otherRef} />
        </label>
      )}
      {publishableKey === null ? (
        <p className={styles.error}>Donations aren&rsquo;t set up yet.</p>
      ) : (
        <div className={styles.pay} data-disabled={!amount || undefined}>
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
            {/* Stripe's page also offers Apple Pay and Google Pay, so not "pay by card" (2026-12-23) */}
            <span>
              {redirecting
                ? 'Opening Stripe'
                : amount
                  ? `Donate ${formatDonation(amount, currency)}`
                  : 'Donate'}
            </span>
            <ArrowLong direction="right" />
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
