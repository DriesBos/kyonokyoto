import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  checkMessage,
  createRateLimiter,
  countryFromHeaders,
  currencyForCountry,
  donationAmount,
  formatDonation,
  toStripeAmount,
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

test('donation currency follows the country: yen in Japan, euro in Europe, else dollars', () => {
  assert.equal(currencyForCountry('JP'), 'jpy');
  assert.equal(currencyForCountry('jp'), 'jpy');
  for (const code of ['NL', 'DE', 'FR', 'GB', 'CH', 'NO'])
    assert.equal(currencyForCountry(code), 'eur');
  for (const code of ['US', 'AU', 'KR', 'TW', '']) assert.equal(currencyForCountry(code), 'usd');
  assert.equal(currencyForCountry(null), 'usd');
  const geo = btoa(JSON.stringify({ country: { code: 'NL', name: 'Netherlands' } }));
  assert.equal(countryFromHeaders(new Headers({ 'x-nf-geo': geo })), 'NL');
  assert.equal(countryFromHeaders(new Headers({ 'x-country': 'JP' })), 'JP');
  assert.equal(countryFromHeaders(new Headers({ 'x-nf-geo': 'not base64 json' })), null);
  assert.equal(countryFromHeaders(new Headers()), null);
});

test('donation amounts: yen whole from ¥100 to ¥100,000, euro/dollars to the cent from 1 to 1,000', () => {
  assert.equal(donationAmount(1000, 'jpy'), 1000);
  assert.equal(donationAmount('2,000', 'jpy'), 2000);
  assert.equal(donationAmount('¥1500', 'jpy'), 1500);
  assert.equal(donationAmount(99, 'jpy'), null);
  assert.equal(donationAmount(100001, 'jpy'), null);
  assert.equal(donationAmount('7.50', 'eur'), 7.5);
  assert.equal(donationAmount('€12', 'eur'), 12);
  assert.equal(donationAmount('$0.99', 'usd'), null);
  assert.equal(donationAmount(1001, 'usd'), null);
  assert.equal(donationAmount('abc', 'eur'), null);
  assert.equal(donationAmount(undefined, 'jpy'), null);
  // Stripe wants minor units, and yen has none
  assert.equal(toStripeAmount(1000, 'jpy'), 1000);
  assert.equal(toStripeAmount(10, 'eur'), 1000);
  assert.equal(toStripeAmount(7.5, 'usd'), 750);
  assert.equal(formatDonation(3000, 'jpy'), '¥3,000');
  assert.equal(formatDonation(10, 'eur'), '€10');
  assert.equal(formatDonation(7.5, 'usd'), '$7.50');
});

test('messages need text up to 2000 characters and an email', () => {
  assert.deepEqual(checkMessage({ message: ' hi ', email: '' }), { ok: false, reason: 'email' });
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
