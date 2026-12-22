import { TextDecoder } from 'node:util';
import { lookup as lookupHost } from 'node:dns/promises';
import { getEnvNumber } from './cli-env.mjs';
import { stripTags } from './html.mjs';
import {
  IMAGE_DIMENSION_PROBE_BYTES,
  parseImageDimensionsFromBytes,
  parseTagAttributes,
} from './images.mjs';
import { normalizeLocaleCode } from './locales.mjs';
import { assertRobotsAllowed, fetchRemote } from './net-safety.mjs';
import { fetchHtmlWithCrawl4Ai } from './render.mjs';
import { sourceAllowsUrl } from './urls.mjs';

const domainFetchSchedule = new Map();

function sleep(ms) {
  return new Promise((resolvePromise) => {
    setTimeout(resolvePromise, ms);
  });
}

// Sites that negotiate language (e.g. Shopify) redirect English URLs to /ja/ when
// Japanese is preferred, so prefer the locale this fetch is collecting.
function buildStaticFetchHeaders(userAgent, locale = null) {
  return {
    'user-agent': userAgent,
    accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'accept-language':
      normalizeLocaleCode(locale) === 'en' ? 'en,en-US;q=0.9,ja;q=0.8' : 'ja,en-US;q=0.9,en;q=0.8',
    'cache-control': 'no-cache',
  };
}

function charsetFromContentType(value) {
  return String(value ?? '').match(/charset\s*=\s*["']?\s*([^\s;"']+)/i)?.[1] ?? null;
}

function charsetFromHtmlBytes(bytes) {
  const prefix = Buffer.from(bytes).subarray(0, 16384).toString('latin1');

  for (const match of prefix.matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = parseTagAttributes(match[0]);
    if (attributes.charset) return attributes.charset;
    if (/^content-type$/i.test(attributes['http-equiv'] ?? '')) {
      const charset = charsetFromContentType(attributes.content);
      if (charset) return charset;
    }
  }

  return null;
}

function normalizeCharsetLabel(value) {
  const label = String(value ?? '')
    .trim()
    .toLowerCase();
  if (/^(?:shift[_-]?jis|sjis|x-sjis|windows-31j|ms932)$/i.test(label)) return 'shift_jis';
  return label || null;
}

function decodeHtmlResponseBytes(bytes, contentType = '') {
  const labels = [charsetFromContentType(contentType), charsetFromHtmlBytes(bytes), 'utf-8']
    .map(normalizeCharsetLabel)
    .filter((label, index, all) => label && all.indexOf(label) === index);

  for (const label of labels) {
    try {
      return new TextDecoder(label).decode(bytes);
    } catch {
      // Unsupported third-party charset. Fall through to UTF-8.
    }
  }

  return new TextDecoder().decode(bytes);
}

function buildImageProbeHeaders(userAgent) {
  return {
    'user-agent': userAgent,
    accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
    range: `bytes=0-${IMAGE_DIMENSION_PROBE_BYTES - 1}`,
  };
}

async function readResponsePrefix(response, byteLimit) {
  if (!response.body?.getReader) {
    const buffer = Buffer.from(await response.arrayBuffer());
    return buffer.subarray(0, byteLimit);
  }

  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;

  try {
    while (total < byteLimit) {
      const { done, value } = await reader.read();
      if (done || !value) break;

      const chunk = Buffer.from(value);
      const remaining = byteLimit - total;
      chunks.push(chunk.length > remaining ? chunk.subarray(0, remaining) : chunk);
      total += Math.min(chunk.length, remaining);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }

  return Buffer.concat(chunks, total);
}

async function fetchImageDimensions(url, userAgent, env, diagnostics = null) {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    getEnvNumber(env, 'CRAWLER_IMAGE_PROBE_TIMEOUT_MS', 10000),
  );

  try {
    await assertRobotsAllowed(url, userAgent, env, diagnostics);
    await waitForDomainDelay(url, env);
    const response = await fetchRemote(
      url,
      {
        headers: buildImageProbeHeaders(userAgent),
        signal: controller.signal,
      },
      lookupHost,
      fetch,
      async (redirectUrl) => {
        await assertRobotsAllowed(redirectUrl, userAgent, env, diagnostics);
        await waitForDomainDelay(redirectUrl, env);
      },
    );

    if (!response.ok && response.status !== 206) return null;

    const bytes = await readResponsePrefix(response, IMAGE_DIMENSION_PROBE_BYTES);
    return parseImageDimensionsFromBytes(bytes, response.headers.get('content-type') ?? '');
  } finally {
    clearTimeout(timeout);
  }
}

function classifyFetchResult({ response = null, html = '', error = null }) {
  if (error) {
    return error?.name === 'TimeoutError' || /timeout|aborted/i.test(error.message ?? '')
      ? 'timeout'
      : 'network_error';
  }

  if (!response) return 'network_error';

  const status = response.status;
  const contentType = response.headers.get('content-type') ?? '';
  const normalizedHtml = html.slice(0, 20000).toLowerCase();
  const htmlWithoutScripts = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ');
  const visibleText = stripTags(htmlWithoutScripts).replace(/\s+/g, ' ').trim();
  const visibleTextLower = visibleText.toLowerCase();
  const titleText = stripTags(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  if (status === 429) return 'rate_limited';
  if ([408, 425, 500, 502, 503, 504].includes(status)) return 'transient_error';
  if ([401, 403].includes(status)) return 'forbidden';
  if (!response.ok) return 'http_error';
  if (contentType && !/html|xml|text\/plain|json/i.test(contentType)) return 'not_html';

  const hasChallengeTitle =
    /\b(just a moment|access denied|attention required|captcha|security check|request blocked)\b/i.test(
      titleText,
    );
  const hasChallengeMarkup = /\b(cf-browser-verification|cf-chl-)\b/i.test(normalizedHtml);
  const hasShortChallengeText =
    visibleText.length < 2000 &&
    /\b(checking your browser|enable cookies|access denied|request blocked|captcha|cloudflare)\b/i.test(
      visibleTextLower,
    );

  if (hasChallengeTitle || hasChallengeMarkup || hasShortChallengeText) {
    return 'bot_challenge';
  }

  if (
    visibleText.length < 500 &&
    /enable javascript|requires javascript|javascript is disabled|<noscript|id=["'](__next|root|app)["']|data-reactroot|webpackJsonp|window\.__NUXT__/i.test(
      html,
    )
  ) {
    return 'js_shell';
  }

  if (html.trim().length < 200) return 'empty_or_suspicious';

  return 'ok';
}

function isRetryableFetchClassification(classification) {
  return ['timeout', 'network_error', 'rate_limited', 'transient_error'].includes(classification);
}

function shouldTryRenderFallback(fetched) {
  return ['js_shell', 'empty_or_suspicious'].includes(fetched?.metadata?.fetch_classification);
}

function getRetryAfterDelayMs(response) {
  const retryAfter = response?.headers?.get('retry-after');
  if (!retryAfter) return null;

  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;

  const dateMs = Date.parse(retryAfter);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }

  return null;
}

function getRetryDelayMs({ attempt, baseDelayMs, response = null, maxDelayMs = 60000 }) {
  const retryAfterDelayMs = getRetryAfterDelayMs(response);
  const delayMs =
    retryAfterDelayMs ??
    baseDelayMs * 2 ** Math.max(0, attempt - 1) +
      Math.floor(Math.random() * Math.min(baseDelayMs, 1000));
  return Math.min(delayMs, maxDelayMs);
}

function getRandomDelayMs(minDelayMs, maxDelayMs) {
  const lower = Math.max(0, Math.min(minDelayMs, maxDelayMs));
  const upper = Math.max(lower, maxDelayMs);
  return lower + Math.floor(Math.random() * (upper - lower + 1));
}

async function waitForDomainDelay(url, env) {
  const minDelayMs = getEnvNumber(env, 'CRAWLER_MIN_DELAY_MS', 1000);
  const maxDelayMs = getEnvNumber(env, 'CRAWLER_MAX_DELAY_MS', 3000);
  if (maxDelayMs <= 0) return;

  let hostname = null;
  try {
    hostname = new URL(url).hostname;
  } catch {
    return;
  }

  const now = Date.now();
  const availableAt = domainFetchSchedule.get(hostname) ?? 0;
  const waitMs = Math.max(0, availableAt - now);
  const nextAvailableAt = Math.max(now, availableAt) + getRandomDelayMs(minDelayMs, maxDelayMs);
  domainFetchSchedule.set(hostname, nextAvailableAt);

  if (waitMs > 0) {
    await sleep(waitMs);
  }
}

async function fetchStaticHtml(url, userAgent, env = {}, context = null) {
  const timeoutMs = getEnvNumber(env, 'CRAWLER_FETCH_TIMEOUT_MS', 30000);
  const maxRetries = getEnvNumber(env, 'CRAWLER_FETCH_RETRIES', 2);
  const baseDelayMs = getEnvNumber(env, 'CRAWLER_RETRY_BASE_DELAY_MS', 1000);
  const retryLog = [];
  let lastError = null;

  for (let attempt = 1; attempt <= maxRetries + 1; attempt += 1) {
    let response = null;
    let html = '';
    let classification = 'network_error';

    try {
      await waitForDomainDelay(url, env);
      response = await fetchRemote(
        url,
        {
          headers: buildStaticFetchHeaders(userAgent, context?.locale),
          signal: AbortSignal.timeout(timeoutMs),
        },
        lookupHost,
        fetch,
        async (redirectUrl) => {
          if (
            context?.allowedDomains?.length &&
            !sourceAllowsUrl({ allowed_domains: context.allowedDomains }, redirectUrl)
          ) {
            throw new Error(`Blocked crawler redirect outside allowed domains: ${redirectUrl}`);
          }
          await assertRobotsAllowed(redirectUrl, userAgent, env, context?.diagnostics);
          await waitForDomainDelay(redirectUrl, env);
        },
      );
      html = decodeHtmlResponseBytes(
        await response.arrayBuffer(),
        response.headers.get('content-type') ?? '',
      );
      classification = classifyFetchResult({ response, html });
      lastError = null;
    } catch (error) {
      lastError = error;
      classification = classifyFetchResult({ error });
    }

    retryLog.push({
      attempt,
      classification,
      status: response?.status ?? null,
      final_url: response?.url ?? null,
    });

    if (!isRetryableFetchClassification(classification) || attempt > maxRetries) {
      if (!response && lastError) {
        throw new Error(
          `Fetch failed for ${url} after ${attempt} attempt${attempt === 1 ? '' : 's'}: ${lastError.message}`,
        );
      }

      return {
        url,
        response,
        html,
        title: html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? null,
        contentType: response.headers.get('content-type'),
        metadata: {
          fetched_via: 'fetch',
          fetch_classification: classification,
          fetch_attempts: attempt,
          fetch_timeout_ms: timeoutMs,
          retry_log: retryLog,
        },
      };
    }

    const delayMs = getRetryDelayMs({
      attempt,
      baseDelayMs,
      response,
      maxDelayMs: getEnvNumber(env, 'CRAWLER_MAX_RETRY_DELAY_MS', 60000),
    });
    await sleep(delayMs);
  }

  throw new Error(`Fetch failed for ${url}`);
}

async function fetchHtml(url, userAgent, env = {}, options = {}) {
  await assertRobotsAllowed(url, userAgent, env, options.context?.diagnostics);

  if (options.renderMode === 'always') {
    const rendered = await fetchHtmlWithCrawl4Ai(url, userAgent, env, options.context);
    if (rendered) return rendered;
  }

  const staticPage = await fetchStaticHtml(url, userAgent, env, options.context);

  if (options.renderMode === 'auto' && shouldTryRenderFallback(staticPage)) {
    const rendered = await fetchHtmlWithCrawl4Ai(url, userAgent, env, options.context);
    if (rendered) {
      return {
        ...rendered,
        metadata: {
          ...rendered.metadata,
          fallback_from: staticPage.metadata,
        },
      };
    }
  }

  return staticPage;
}

export {
  domainFetchSchedule,
  sleep,
  buildStaticFetchHeaders,
  charsetFromContentType,
  charsetFromHtmlBytes,
  normalizeCharsetLabel,
  decodeHtmlResponseBytes,
  buildImageProbeHeaders,
  readResponsePrefix,
  fetchImageDimensions,
  classifyFetchResult,
  isRetryableFetchClassification,
  shouldTryRenderFallback,
  getRetryAfterDelayMs,
  getRetryDelayMs,
  getRandomDelayMs,
  waitForDomainDelay,
  fetchStaticHtml,
  fetchHtml,
};
