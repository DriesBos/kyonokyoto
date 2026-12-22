import assert from 'node:assert/strict';
import test from 'node:test';
import { checkSignup, isValidEmail } from '../src/lib/newsletter.ts';

test('newsletter signup needs a valid email and the US-storage consent (APPI)', () => {
  assert.equal(isValidEmail('a@b.jp'), true);
  assert.equal(isValidEmail('a b@c.jp'), false);
  assert.equal(isValidEmail('nope'), false);
  assert.deepEqual(checkSignup({ email: ' A@B.jp ', consent: true }), {
    ok: true,
    email: 'a@b.jp',
  });
  assert.deepEqual(checkSignup({ email: 'a@b.jp', consent: false }), {
    ok: false,
    reason: 'consent',
  });
  assert.deepEqual(checkSignup({ email: 'x', consent: true }), { ok: false, reason: 'email' });
  assert.deepEqual(checkSignup({ email: 'a@b.jp', consent: true, website: 'spam' }), {
    ok: false,
    reason: 'bot',
  });
  assert.deepEqual(checkSignup(null), { ok: false, reason: 'email' });
});
