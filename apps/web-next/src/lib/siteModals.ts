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
// Yen is zero-decimal in Stripe: the amount is whole yen, not cents.
export const DONATION_CURRENCY = 'jpy';
export const DONATION_PRESETS = [500, 1000, 3000] as const;
export const DONATION_DEFAULT = 1000;
export const DONATION_MIN = 100;
export const DONATION_MAX = 100000;

/** Yen as typed ("2,000", "¥1500", 800) to a whole number, or null when out of range. */
export const donationYen = (input: unknown): number | null => {
  const raw =
    typeof input === 'number'
      ? input
      : typeof input === 'string'
        ? Number(input.replace(/[¥￥,\s]/g, ''))
        : NaN;
  if (!Number.isFinite(raw)) return null;
  const yen = Math.round(raw);
  return yen >= DONATION_MIN && yen <= DONATION_MAX ? yen : null;
};

export const formatYen = (yen: number) => `¥${yen.toLocaleString('en-US')}`;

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
  if (email && !looksLikeEmail(email)) return { ok: false, reason: 'email' };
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
