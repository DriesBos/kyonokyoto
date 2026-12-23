// Loads Stripe.js from js.stripe.com (Stripe requires that, no bundling) and types the little of
// it the donation form uses. No npm dependency. Ported from Komorebi Reader (peace-rss).
const STRIPE_JS_URL = 'https://js.stripe.com/endive/stripe.js';

type StripeError = { message?: string };

export type ExpressCheckoutEvent = {
  availablePaymentMethods?: Record<string, boolean>;
  paymentFailed?: (options?: { reason?: 'fail' | 'invalid_shipping_address' }) => void;
};

export type StripeExpressCheckout = {
  mount: (element: HTMLElement) => void;
  destroy: () => void;
  on: (
    event: 'ready' | 'confirm' | 'cancel',
    handler: (event: ExpressCheckoutEvent) => void,
  ) => void;
};

export type StripeElements = {
  update: (options: { amount: number; currency?: string }) => void;
  submit: () => Promise<{ error?: StripeError }>;
  create: (type: 'expressCheckout', options: Record<string, unknown>) => StripeExpressCheckout;
};

export type StripeClient = {
  elements: (options: Record<string, unknown>) => StripeElements;
  confirmPayment: (options: Record<string, unknown>) => Promise<{ error?: StripeError }>;
};

declare global {
  interface Window {
    Stripe?: (publishableKey: string) => StripeClient;
  }
}

let script: Promise<void> | null = null;
const clients = new Map<string, StripeClient>();

export function loadStripe(publishableKey: string): Promise<StripeClient> {
  const cached = clients.get(publishableKey);
  if (cached) return Promise.resolve(cached);
  script ??= new Promise<void>((resolve, reject) => {
    if (window.Stripe) return resolve();
    const tag = document.createElement('script');
    tag.src = STRIPE_JS_URL;
    tag.async = true;
    tag.onload = () => resolve();
    tag.onerror = () => {
      script = null;
      reject(new Error('Could not load Stripe.'));
    };
    document.head.appendChild(tag);
  });
  return script.then(() => {
    if (!window.Stripe) throw new Error('Could not load Stripe.');
    const client = window.Stripe(publishableKey);
    clients.set(publishableKey, client);
    return client;
  });
}
