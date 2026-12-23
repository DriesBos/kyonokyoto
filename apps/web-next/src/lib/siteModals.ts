// Donation and message modals (Dries 2026-12-22). Shared by the API routes, the modals and the
// tests, so nothing here may import server-only modules.

export type SiteModalId = 'donation' | 'message';

// Links that open a modal carry data-site-modal="<id>" (about text, footer). /about/#donation and
// /about/#message open one on load; Stripe Checkout returns to #donation-thanks.
export const modalFromHash = (hash: string): { id: SiteModalId; thanks: boolean } | null => {
  const value = hash.replace(/^#/, '');
  if (value === 'donation' || value === 'message') return { id: value, thanks: false };
  if (value === 'donation-thanks') return { id: 'donation', thanks: true };
  return null;
};

// ---- donation (Stripe) -------------------------------------------------------------------------
// Currency by the visitor's country (Dries 2026-12-23): yen in Japan, euro in Europe, dollars
// anywhere else, with a ¥ € $ switch for travellers. Fixed round amounts per currency, no
// exchange rates. Amounts are whole units here; Stripe gets minor units (yen has none).
export type DonationCurrency = 'jpy' | 'eur' | 'usd';

type CurrencyRules = {
  symbol: string;
  presets: readonly [number, number, number];
  default: number;
  min: number;
  max: number;
  // Stripe's minor units per unit: 1 for zero-decimal yen, 100 for cents
  minor: number;
};

export const DONATION_CURRENCIES: Record<DonationCurrency, CurrencyRules> = {
  jpy: {
    symbol: '¥',
    // ≈ $6.50 / $10 / $19 at ¥155–160 per dollar (Dec 2026)
    presets: [1000, 1500, 3000],
    default: 1500,
    min: 100,
    max: 100000,
    minor: 1,
  },
  eur: { symbol: '€', presets: [5, 10, 20], default: 10, min: 1, max: 1000, minor: 100 },
  usd: { symbol: '$', presets: [5, 10, 20], default: 10, min: 1, max: 1000, minor: 100 },
};

export const DONATION_CURRENCY_ORDER: readonly DonationCurrency[] = ['jpy', 'eur', 'usd'];

export const isDonationCurrency = (value: unknown): value is DonationCurrency =>
  value === 'jpy' || value === 'eur' || value === 'usd';

// EU and EEA countries plus the UK, Switzerland and Europe's other small states: euros, to keep
// it to three currencies (Dries 2026-12-23).
const EUROPE = new Set(
  (
    'AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK ' +
    'IS LI NO GB CH AD MC SM VA ME XK AL BA MK RS MD UA GI IM JE GG FO AX'
  ).split(' '),
);

/** ISO 3166 alpha-2 country code (any case) → donation currency. Unknown → dollars. */
export const currencyForCountry = (country: string | null | undefined): DonationCurrency => {
  const code = (country ?? '').trim().toUpperCase();
  if (code === 'JP') return 'jpy';
  return EUROPE.has(code) ? 'eur' : 'usd';
};

/** Country from Netlify's geolocation headers (x-nf-geo is base64 JSON), or null locally. */
export const countryFromHeaders = (headers: Headers): string | null => {
  const direct = headers.get('x-country');
  if (direct) return direct;
  const geo = headers.get('x-nf-geo');
  if (!geo) return null;
  try {
    const decoded = JSON.parse(atob(geo)) as { country?: { code?: string } };
    return decoded.country?.code ?? null;
  } catch {
    return null;
  }
};

/** An amount as typed ("2,000", "¥1500", "7.50", 10) in whole units, or null when out of range. */
export const donationAmount = (input: unknown, currency: DonationCurrency): number | null => {
  const rules = DONATION_CURRENCIES[currency];
  const raw =
    typeof input === 'number'
      ? input
      : typeof input === 'string'
        ? Number(input.replace(/[¥￥€$,\s]/g, ''))
        : NaN;
  if (!Number.isFinite(raw)) return null;
  // yen in whole yen, euro and dollars to the cent
  const amount = Math.round(raw * rules.minor) / rules.minor;
  return amount >= rules.min && amount <= rules.max ? amount : null;
};

/** Whole units → Stripe's integer amount (¥1,000 → 1000, €10 → 1000). */
export const toStripeAmount = (amount: number, currency: DonationCurrency) =>
  Math.round(amount * DONATION_CURRENCIES[currency].minor);

export const formatDonation = (amount: number, currency: DonationCurrency) => {
  const { symbol, minor } = DONATION_CURRENCIES[currency];
  const whole = Number.isInteger(amount);
  return `${symbol}${amount.toLocaleString('en-US', {
    minimumFractionDigits: minor > 1 && !whole ? 2 : 0,
    maximumFractionDigits: minor > 1 ? 2 : 0,
  })}`;
};

// ---- message (Resend) --------------------------------------------------------------------------
export const MESSAGE_MAX = 2000;

export type MessageInput = { message?: unknown; email?: unknown; website?: unknown };

export type MessageCheck =
  | { ok: true; message: string; email: string | null }
  | { ok: false; reason: 'message' | 'email' | 'bot' };

const looksLikeEmail = (value: string) =>
  value.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export const checkMessage = (body: unknown): MessageCheck => {
  const input = (body ?? {}) as MessageInput;
  // honeypot: a hidden field people never fill
  if (typeof input.website === 'string' && input.website.trim())
    return { ok: false, reason: 'bot' };
  const message = typeof input.message === 'string' ? input.message.trim() : '';
  if (!message || message.length > MESSAGE_MAX) return { ok: false, reason: 'message' };
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  // Required since 2026-12-23 (Dries): every message needs an address to answer
  if (!looksLikeEmail(email)) return { ok: false, reason: 'email' };
  return { ok: true, message, email: email || null };
};

/** Plain-text email Dries receives for a message. */
export const messageEmail = (message: string, email: string | null, page: string | null) => ({
  subject: `Message from kyonokyoto.xyz${email ? ` (${email})` : ''}`,
  text: [
    message,
    '',
    '—',
    email ? `Reply goes to: ${email}` : 'No email left, so no reply possible.',
    page ? `Sent from: ${page}` : null,
  ]
    .filter((line) => line !== null)
    .join('\n'),
});

// Small in-memory limit per IP for the public form routes. A Netlify function instance lives a
// while, so this stops bursts, not a determined sender (the honeypot handles most bots).
export const createRateLimiter = (max: number, windowMs: number) => {
  const hits = new Map<string, number[]>();
  return (key: string, now = Date.now()) => {
    const recent = (hits.get(key) ?? []).filter((time) => now - time < windowMs);
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 5000) hits.clear();
    return recent.length > max;
  };
};

export const clientIp = (request: Request) =>
  request.headers.get('x-nf-client-connection-ip') ||
  request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
  'unknown';
