import { RESEND_SEGMENT_ID, checkSignup } from '@/lib/newsletter';

// POST /api/newsletter/ {email, consent}: adds the address to the Resend newsletter segment.
// Answers {ok} with 200, 400 (bad input), 503 (no key configured) or 502 (Resend failed).
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const check = checkSignup(body);
  // a bot gets the same answer as a person, so it learns nothing
  if (!check.ok && check.reason === 'bot') return Response.json({ ok: true });
  if (!check.ok) return Response.json({ ok: false, reason: check.reason }, { status: 400 });

  const key = process.env.RESEND_API_KEY;
  if (!key) return Response.json({ ok: false, reason: 'unavailable' }, { status: 503 });

  const response = await fetch('https://api.resend.com/contacts', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: check.email,
      unsubscribed: false,
      segments: [{ id: RESEND_SEGMENT_ID }],
    }),
  }).catch(() => null);

  if (!response?.ok) {
    const detail = response ? await response.text().catch(() => '') : 'network error';
    // someone signing up twice is fine
    if (/already exists/i.test(detail)) return Response.json({ ok: true });
    console.error('newsletter signup failed', response?.status, detail.slice(0, 300));
    return Response.json({ ok: false, reason: 'failed' }, { status: 502 });
  }
  return Response.json({ ok: true });
}
