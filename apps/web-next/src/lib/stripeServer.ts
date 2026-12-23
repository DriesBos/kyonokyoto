import 'server-only';

import { toStripeAmount, type DonationCurrency } from '@/lib/siteModals';

// Minimal Stripe REST client, ported from Komorebi Reader (peace-rss lib/stripeServer.ts): no SDK,
// two calls. Keys come from STRIPE_SECRET_KEY / STRIPE_PUBLISHABLE_KEY in the Netlify env vars
// (test keys sk_test_/pk_test_ in .env.local).
const STRIPE_API = 'https://api.stripe.com/v1';
// Pinned so a Dashboard upgrade can't change responses; matches Stripe.js (lib/stripeJs.ts).
const STRIPE_VERSION = '2026-11-18.endive';

const DESCRIPTION = 'Donation to Kyō no Kyōto';
const PROJECT = 'kyonokyoto';
// Card statements read "<account descriptor>* KYONOKYOTO".
const STATEMENT_SUFFIX = 'KYONOKYOTO';

export class StripeUnavailable extends Error {}

export function stripePublishableKey(): string | null {
  const secret = process.env.STRIPE_SECRET_KEY?.trim();
  const publishable = process.env.STRIPE_PUBLISHABLE_KEY?.trim();
  return secret && publishable ? publishable : null;
}

async function stripePost<T>(path: string, params: Record<string, string>): Promise<T> {
  const secret = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secret) throw new StripeUnavailable('Stripe is not set up');
  const headers = {
    Authorization: `Bearer ${secret}`,
    'Content-Type': 'application/x-www-form-urlencoded',
    'Stripe-Version': STRIPE_VERSION,
    // same key on the retry, so a lost response can't create a second payment
    'Idempotency-Key': crypto.randomUUID(),
  };
  const send = () =>
    fetch(`${STRIPE_API}${path}`, {
      method: 'POST',
      headers,
      body: new URLSearchParams(params),
      cache: 'no-store',
    });
  // one retry on a network error or a 5xx, as Stripe's SDKs do
  let response = await send().catch(() => null);
  if (!response || response.status >= 500) response = await send().catch(() => null);
  const data = (await response?.json().catch(() => null)) as
    (T & { error?: { message?: string } }) | null;
  if (!response?.ok || !data) {
    console.error('Stripe request failed', path, response?.status, data?.error?.message);
    throw new Error('Stripe request failed');
  }
  return data;
}

/** Apple Pay / Google Pay (Express Checkout Element): the sheet confirms with this secret. */
export async function createDonationPaymentIntent(amount: number, currency: DonationCurrency) {
  const intent = await stripePost<{ client_secret: string }>('/payment_intents', {
    amount: String(toStripeAmount(amount, currency)),
    currency,
    // wallets pay as cards; must match the Elements options in DonationForm
    'allowed_payment_method_types[0]': 'card',
    description: DESCRIPTION,
    statement_descriptor_suffix: STATEMENT_SUFFIX,
    'metadata[project]': PROJECT,
  });
  return intent.client_secret;
}

/** "pay by card": Stripe's hosted Checkout page, back to the modal afterwards. */
export async function createDonationCheckout(
  amount: number,
  currency: DonationCurrency,
  origin: string,
  returnPath: string,
) {
  const session = await stripePost<{ url: string }>('/checkout/sessions', {
    mode: 'payment',
    submit_type: 'donate',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': currency,
    'line_items[0][price_data][unit_amount]': String(toStripeAmount(amount, currency)),
    'line_items[0][price_data][product_data][name]': DESCRIPTION,
    'payment_intent_data[description]': DESCRIPTION,
    'payment_intent_data[statement_descriptor_suffix]': STATEMENT_SUFFIX,
    'payment_intent_data[metadata][project]': PROJECT,
    'metadata[project]': PROJECT,
    success_url: `${origin}${returnPath}#donation-thanks`,
    cancel_url: `${origin}${returnPath}#donation`,
  });
  return session.url;
}
