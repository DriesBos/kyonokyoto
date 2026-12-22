import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  checkMessage,
  createRateLimiter,
  donationYen,
  formatYen,
  messageEmail,
  modalFromHash,
} from '../src/lib/siteModals.ts';
import { contentSecurityPolicy } from '../next.config.mjs';

const app = new URL('../src/app/', import.meta.url);

test('modal hashes: #donation, #message and the Checkout return', () => {
  assert.deepEqual(modalFromHash('#donation'), { id: 'donation', thanks: false });
  assert.deepEqual(modalFromHash('message'), { id: 'message', thanks: false });
  assert.deepEqual(modalFromHash('#donation-thanks'), { id: 'donation', thanks: true });
  // city filter hashes are not modals
  assert.equal(modalFromHash('#type=art'), null);
  assert.equal(modalFromHash(''), null);
});

test('donation amounts are whole yen from ¥100 to ¥100,000', () => {
  assert.equal(donationYen(1000), 1000);
  assert.equal(donationYen('2,000'), 2000);
  assert.equal(donationYen('¥1500'), 1500);
  assert.equal(donationYen(99), null);
  assert.equal(donationYen(100001), null);
  assert.equal(donationYen('abc'), null);
  assert.equal(donationYen(undefined), null);
  assert.equal(formatYen(3000), '¥3,000');
});

test('messages need text up to 2000 characters; the email is optional', () => {
  assert.deepEqual(checkMessage({ message: ' hi ', email: '' }), {
    ok: true,
    message: 'hi',
    email: null,
  });
  assert.deepEqual(checkMessage({ message: 'hi', email: ' A@B.jp ' }), {
    ok: true,
    message: 'hi',
    email: 'a@b.jp',
  });
  assert.deepEqual(checkMessage({ message: 'hi', email: 'nope' }), { ok: false, reason: 'email' });
  assert.deepEqual(checkMessage({ message: '   ' }), { ok: false, reason: 'message' });
  assert.deepEqual(checkMessage({ message: 'x'.repeat(2001) }), { ok: false, reason: 'message' });
  assert.deepEqual(checkMessage({ message: 'hi', website: 'spam' }), { ok: false, reason: 'bot' });
  assert.deepEqual(checkMessage(null), { ok: false, reason: 'message' });
  const mail = messageEmail('hello', 'a@b.jp', '/about/');
  assert.match(mail.subject, /a@b\.jp/);
  assert.match(mail.text, /hello[\s\S]*Reply goes to: a@b\.jp[\s\S]*Sent from: \/about\//);
});

test('rate limiter allows max requests per window', () => {
  const limited = createRateLimiter(2, 1000);
  assert.equal(limited('ip', 0), false);
  assert.equal(limited('ip', 10), false);
  assert.equal(limited('ip', 20), true);
  assert.equal(limited('ip', 2000), false);
});

test('about text and footer open the modals; CSP allows Stripe.js', async () => {
  const [about, footer] = await Promise.all([
    readFile(new URL('about/page.tsx', app), 'utf8'),
    readFile(new URL('SiteFooter.tsx', app), 'utf8'),
  ]);
  assert.match(
    about,
    /data-site-modal="donation"[\s\S]*donation[\s\S]*data-site-modal="message"[\s\S]*feedback or tips/,
  );
  assert.match(
    footer,
    /newsletter[\s\S]*data-site-modal="donation"[\s\S]*donation[\s\S]*data-site-modal="message"[\s\S]*feedback[\s\S]*privacy/,
  );
  assert.match(footer, /<SiteModals \/>/);
  const csp = contentSecurityPolicy();
  assert.match(csp, /script-src[^;]*https:\/\/js\.stripe\.com/);
  assert.match(csp, /connect-src[^;]*https:\/\/api\.stripe\.com/);
  assert.match(csp, /frame-src[^;]*https:\/\/js\.stripe\.com/);
});
