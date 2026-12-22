// @ts-check
import { readFileSync } from 'node:fs';

// ponytail: no images.remotePatterns — event images go through Netlify Image CDN
// (/.netlify/images, allowlist in netlify.toml), same pipeline as apps/web.
// Next caps remotePatterns at 50; our source allowlist is 272 hosts.

// City and festival pages get their CDN lifetime and purge tag from src/proxy.ts (lib/cdnCache).

// Next streams its RSC payload through inline scripts, and pages are cached on the CDN, so a
// per-request nonce would be shared by every visitor of a cached copy. apps/web hashes inline
// scripts in its middleware; Next cannot rewrite the streamed HTML, so inline scripts stay allowed
// and the policy locks down every other resource type instead.
export const contentSecurityPolicy = ({ dev = false } = {}) =>
  [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''} https://www.googletagmanager.com https://www.youtube.com https://maps.googleapis.com https://js.stripe.com https://*.js.stripe.com`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: blob: https:",
    // Google Maps loads its control font (Google Sans / Roboto) from Google Fonts
    "font-src 'self' data: https://fonts.gstatic.com",
    "connect-src 'self' https://*.supabase.co https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://maps.googleapis.com https://maps.gstatic.com https://www.google.com https://www.youtube.com https://api.stripe.com",
    // Stripe.js (donation modal): its script, API calls and the wallet button / 3DS frames
    'frame-src https://www.youtube-nocookie.com https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com',
    "worker-src 'self' blob:",
    "manifest-src 'self'",
  ].join('; ');

export const securityHeaders = ({ dev = false } = {}) => [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy({ dev }) },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
];

/** @param {string | undefined} context @param {string | undefined} enabled */
export const betaQaBuildFlag = (context, enabled) =>
  (context === 'deploy-preview' || context === 'branch-deploy') && enabled === '1' ? '1' : '0';

// The netlify.toml [images] remote_images regexes, as written in the file (TOML escapes undone).
/** @param {string} toml @returns {string[]} */
export const remoteImagePatterns = (toml) => {
  const block = toml.match(/^\s*remote_images\s*=\s*\[([\s\S]*?)\]/m)?.[1] ?? '';
  return [...block.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(([, value]) =>
    value.replace(/\\(.)/g, '$1'),
  );
};

// Inlined at build so image URLs from hosts added after the deploy (new sources go live with the
// crawl, not a deploy) load straight from the venue site instead of a failing Image CDN request.
const builtRemoteImagePatterns = () => {
  try {
    return JSON.stringify(
      remoteImagePatterns(readFileSync(new URL('../../netlify.toml', import.meta.url), 'utf8')),
    );
  } catch {
    return '';
  }
};

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Inlined at build time; only deploy-preview and branch-deploy (e.g. `preview` branch) contexts expose beta rows.
  env: {
    NEXT_PUBLIC_BETA_QA: betaQaBuildFlag(process.env.CONTEXT, process.env.BETA_EVENTS_QA),
    NEXT_PUBLIC_REMOTE_IMAGE_PATTERNS: builtRemoteImagePatterns(),
  },
  // No x-powered-by: Next.js on responses.
  poweredByHeader: false,
  // the Instagram post renderer (/dev/socials) measures text with fontkit; keep it unbundled
  serverExternalPackages: ['fontkit'],
  allowedDevOrigins: ['127.0.0.1'],
  trailingSlash: true,
  // Several root layouts (src/app/[city]/..., src/app/dev), so unmatched URLs need
  // src/app/global-not-found.tsx for a styled 404.
  experimental: { globalNotFound: true },
  // Local dev only: on Netlify, netlify.toml redirects `/` at the edge before Next sees it.
  async redirects() {
    return [{ source: '/', destination: '/kyoto/en/', permanent: false }];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders({ dev: process.env.NODE_ENV !== 'production' }),
      },
    ];
  },
};

export default nextConfig;
