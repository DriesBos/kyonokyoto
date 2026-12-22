import { clientIp, createRateLimiter, donationYen } from '@/lib/siteModals';
import {
  StripeUnavailable,
  createDonationCheckout,
  createDonationPaymentIntent,
  stripePublishableKey,
} from '@/lib/stripeServer';

// Donations through Stripe (Dries 2026-12-22), the Komorebi Reader way: no webhooks, the Stripe
// Dashboard is the record. GET → {publishableKey} (null when not configured).
// POST {amount, method: 'wallet'} → {clientSecret}; {amount, method: 'card', path} → {url}.
export const dynamic = 'force-dynamic';

const limited = createRateLimiter(20, 10 * 60 * 1000);

export function GET() {
  return Response.json({ publishableKey: stripePublishableKey() });
}

// the page to return to after Checkout: a same-site path only
const safePath = (value: unknown) =>
  typeof value === 'string' && /^\/[\w\-/]*$/.test(value) && !value.startsWith('//')
    ? value
    : '/about/';

export async function POST(request: Request) {
  if (limited(clientIp(request))) {
    return Response.json({ ok: false, reason: 'busy' }, { status: 429 });
  }
  const body = (await request.json().catch(() => null)) as {
    amount?: unknown;
    method?: unknown;
    path?: unknown;
  } | null;
  const yen = donationYen(body?.amount);
  if (yen === null) return Response.json({ ok: false, reason: 'amount' }, { status: 400 });
  try {
    if (body?.method === 'card') {
      // the host the visitor is on (production, preview or local), so Checkout returns there
      const origin = new URL(request.url).origin;
      const url = await createDonationCheckout(yen, origin, safePath(body.path));
      return Response.json({ ok: true, url });
    }
    return Response.json({ ok: true, clientSecret: await createDonationPaymentIntent(yen) });
  } catch (error) {
    if (error instanceof StripeUnavailable) {
      return Response.json({ ok: false, reason: 'unavailable' }, { status: 503 });
    }
    return Response.json({ ok: false, reason: 'failed' }, { status: 502 });
  }
}
