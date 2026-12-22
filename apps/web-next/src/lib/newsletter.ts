// Newsletter signups (Dries 2026-12-21): collected in Resend as contacts in the "KyoNoKyoto
// newsletter" segment, until a newsletter tool is picked (Resend can also send broadcasts to it).
// RESEND_API_KEY lives in the Netlify env vars only (full-access key: contacts need it).
export const RESEND_SEGMENT_ID =
  process.env.RESEND_SEGMENT_ID ?? '682c7a0b-9bec-416d-bcea-302b262588d2';

export type NewsletterSignup = { email: string; consent: boolean; website?: string };

// Practical email check: something@something.tld, no spaces, at most 320 characters (Resend's cap).
export const isValidEmail = (value: string) =>
  value.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export type SignupCheck =
  { ok: true; email: string } | { ok: false; reason: 'email' | 'consent' | 'bot' };

export const checkSignup = (body: unknown): SignupCheck => {
  const input = (body ?? {}) as Partial<NewsletterSignup>;
  // honeypot: a hidden field people never fill
  if (typeof input.website === 'string' && input.website.trim())
    return { ok: false, reason: 'bot' };
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (!isValidEmail(email)) return { ok: false, reason: 'email' };
  // APPI: the address is stored by a US service, so the visitor agrees to that first
  if (input.consent !== true) return { ok: false, reason: 'consent' };
  return { ok: true, email };
};
