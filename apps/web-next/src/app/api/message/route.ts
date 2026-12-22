import { CONTACT_EMAIL } from '@/lib/siteLinks';
import { checkMessage, clientIp, createRateLimiter, messageEmail } from '@/lib/siteModals';

// POST /api/message/ {message, email?, website}: emails the message to the team through Resend
// (Dries 2026-12-22). Nothing is stored. Answers {ok} with 200, 400 (bad input), 429, 503 (no
// key configured) or 502 (Resend failed).
// MESSAGE_FROM must be on a domain verified in Resend; MESSAGE_TO defaults to the contact address.
const DEFAULT_FROM = 'Kyō no Kyōto <messages@kyonokyoto.xyz>';
const limited = createRateLimiter(5, 10 * 60 * 1000);

export async function POST(request: Request) {
  if (limited(clientIp(request))) {
    return Response.json({ ok: false, reason: 'busy' }, { status: 429 });
  }
  const body = await request.json().catch(() => null);
  const check = checkMessage(body);
  // a bot gets the same answer as a person, so it learns nothing
  if (!check.ok && check.reason === 'bot') return Response.json({ ok: true });
  if (!check.ok) return Response.json({ ok: false, reason: check.reason }, { status: 400 });

  const key = process.env.RESEND_API_KEY;
  if (!key) return Response.json({ ok: false, reason: 'unavailable' }, { status: 503 });

  const page = typeof body?.page === 'string' ? body.page.slice(0, 200) : null;
  const { subject, text } = messageEmail(check.message, check.email, page);
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      // a retried request can't send the message twice
      'Idempotency-Key': crypto.randomUUID(),
    },
    body: JSON.stringify({
      from: process.env.MESSAGE_FROM || DEFAULT_FROM,
      to: [process.env.MESSAGE_TO || CONTACT_EMAIL],
      ...(check.email ? { reply_to: check.email } : {}),
      subject,
      text,
    }),
  }).catch(() => null);

  if (!response?.ok) {
    const detail = response ? await response.text().catch(() => '') : 'network error';
    console.error('message send failed', response?.status, detail.slice(0, 300));
    return Response.json({ ok: false, reason: 'failed' }, { status: 502 });
  }
  return Response.json({ ok: true });
}
