import { decodeHtml, extractTagAttribute, selectElements, selectorsFor } from './html.mjs';
import { sourceSkipsUrl } from './source-options.mjs';

function canonicalizeUrlWithoutHash(url) {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    parsed.protocol = parsed.protocol.toLowerCase();
    parsed.hostname = parsed.hostname.toLowerCase();
    return parsed.toString();
  } catch {
    return String(url ?? '').replace(/#.*$/, '');
  }
}

function detailPageCacheKey(url) {
  return canonicalizeUrlWithoutHash(url);
}

function canonicalizeComparableUrl(url) {
  const canonical = canonicalizeUrlWithoutHash(url);
  try {
    const parsed = new URL(canonical);
    parsed.pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    return parsed.toString();
  } catch {
    return canonical.replace(/\/+$/, '');
  }
}

function resolveHref(href, baseUrl) {
  if (!href || /^(mailto|tel|javascript):/i.test(href)) return null;

  try {
    return canonicalizeUrlWithoutHash(new URL(decodeHtml(href), baseUrl).toString());
  } catch {
    return null;
  }
}

function normalizeUrl(value, baseUrl) {
  try {
    const sanitizedValue = decodeHtml(value).replaceAll('\u0000', '').replaceAll('＆', '&');
    const url = new URL(sanitizedValue, baseUrl);
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

function sourceAllowsUrl(source, url) {
  try {
    const host = new URL(url).hostname;
    return (source.allowed_domains ?? []).some(
      (domain) => host === domain || host.endsWith(`.${domain}`),
    );
  } catch {
    return false;
  }
}

function pathnameMatchesPattern(pathname, pattern) {
  const normalizedPathname = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const normalizedPattern = pattern.toLowerCase().replace(/\/+$/, '') || '/';
  return normalizedPathname.includes(normalizedPattern) && normalizedPathname !== normalizedPattern;
}

function urlMatchesEventPattern(url, pattern) {
  const parsed = new URL(url);
  return pattern.startsWith('?')
    ? parsed.search.toLowerCase().includes(pattern.toLowerCase())
    : pathnameMatchesPattern(parsed.pathname, pattern);
}

function getGenericDetailUrlRecencyHint(url) {
  const parsed = new URL(url);
  const haystack = `${parsed.pathname} ${parsed.search}`;
  const hints = [];

  for (const match of haystack.matchAll(/(20\d{2})[./_-](\d{1,2})(?:[./_-](\d{1,2}))?/g)) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3] ?? '1');

    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      hints.push(year * 10000 + month * 100 + day);
    }
  }

  for (const match of haystack.matchAll(/(?:^|[\/=_-])(20\d{2})(?:[\/._-]|$)/g)) {
    hints.push(Number(match[1]) * 10000);
  }

  const postId = Number(parsed.searchParams.get('p') ?? '0');
  if (Number.isFinite(postId) && postId > 0) hints.push(postId);

  const pageId = Number(parsed.searchParams.get('page_id') ?? '0');
  if (Number.isFinite(pageId) && pageId > 0) hints.push(pageId);

  for (const match of haystack.matchAll(/(?:^|[\/=_-])(\d{5,})(?:[\/._-]|$)/g)) {
    hints.push(Number(match[1]));
  }

  return hints.length ? Math.max(...hints) : 0;
}

function scoreGenericDetailUrl(source, url) {
  const parsed = new URL(url);
  const pathname = parsed.pathname.toLowerCase();
  const search = parsed.search.toLowerCase();
  if (/\.(?:jpe?g|png|gif|webp|svg|pdf|zip|css|js)$/i.test(pathname)) return 0;
  if (
    /\/(?:archive|archives|category|categories|tag|tags|event_category|access|about|contact|privacy|guide|faq|feed|form)(?:\/|$)/.test(
      pathname,
    ) ||
    /\/(?:customer_authentication|cart)(?:\/|$)/.test(pathname) ||
    /\/collections\/all(?:\/|$)/.test(pathname) ||
    /\/pages\/about(?:\/|$)/.test(pathname) ||
    /\/(?:search|list)\.cgi$/.test(pathname) ||
    /\/xmlrpc\.php$/.test(pathname) ||
    /\/wp-json\/?$/.test(pathname)
  ) {
    return 0;
  }
  if (
    parsed.searchParams.has('rest_route') ||
    parsed.searchParams.has('feed') ||
    parsed.searchParams.has('author')
  ) {
    return 0;
  }

  const patterns = (source.event_page_patterns ?? []).filter(
    (pattern) => pattern && pattern !== '/',
  );
  const patternScore = patterns.some((pattern) => urlMatchesEventPattern(url, pattern)) ? 8 : 0;
  const keywordScore =
    /event|exhibition|exhibit|program|live|schedule|news|journal|show|artist|展|催|公演/i.test(
      `${pathname} ${search}`,
    )
      ? 4
      : 0;
  const dateScore = /20\d{2}|202\d|\d{4}[./-]\d{1,2}/.test(`${pathname} ${search}`) ? 2 : 0;
  const depthScore = pathname.split('/').filter(Boolean).length > 1 ? 1 : 0;
  const queryScore = parsed.searchParams.has('p') ? 6 : 0;

  return patternScore + keywordScore + dateScore + depthScore + queryScore;
}

function extractConfiguredDetailUrls(listingHtml, listingUrl, source) {
  const listingLinkSelectors = selectorsFor(source, 'listing_links');
  if (!listingLinkSelectors.length) return [];

  return listingLinkSelectors
    .flatMap((selector) => selectElements(listingHtml, selector))
    .flatMap((element) => {
      const directHref = /^<a\b/i.test(element) ? extractTagAttribute(element, 'href') : null;
      const nestedHrefs = [...element.matchAll(/<a\b[^>]+href=(["'])(.*?)\1/gi)].map(
        (match) => match[2],
      );

      return [directHref, ...nestedHrefs].filter(Boolean);
    })
    .map((href) => normalizeUrl(href, listingUrl))
    .filter(Boolean)
    .filter((url) => sourceAllowsUrl(source, url))
    .filter((url) => !sourceSkipsUrl(source, url))
    .filter((url) => url !== listingUrl);
}

function extractGenericDetailUrls(listingHtml, listingUrl, source, limit = 8) {
  const configuredUrls = extractConfiguredDetailUrls(listingHtml, listingUrl, source);
  const hasConfiguredListingSelectors = selectorsFor(source, 'listing_links').length > 0;

  if (hasConfiguredListingSelectors) {
    return [...new Set(configuredUrls)].slice(0, limit);
  }

  const urls = [...listingHtml.matchAll(/<a\b[^>]+href=(["'])(.*?)\1/gi)]
    .map((match) => normalizeUrl(match[2], listingUrl))
    .filter(Boolean)
    .filter((url) => sourceAllowsUrl(source, url))
    .filter((url) => !sourceSkipsUrl(source, url))
    .filter((url) => url !== listingUrl);

  const patterns = (source.event_page_patterns ?? []).filter(
    (pattern) => pattern && pattern !== '/',
  );
  const scoredUrls = [...new Set(urls)]
    .map((url) => ({
      url,
      score: scoreGenericDetailUrl(source, url),
      recencyHint: getGenericDetailUrlRecencyHint(url),
      matchesPattern: patterns.some((pattern) => urlMatchesEventPattern(url, pattern)),
    }))
    .filter((entry) => entry.score > 0)
    .sort(
      (left, right) =>
        right.score - left.score ||
        right.recencyHint - left.recencyHint ||
        left.url.localeCompare(right.url),
    )
    .slice(0, limit * 4);

  const preferredUrls = scoredUrls.filter((entry) => entry.matchesPattern);
  const finalUrls = (preferredUrls.length ? preferredUrls : scoredUrls)
    .slice(0, limit)
    .map((entry) => entry.url);

  return finalUrls.length ? finalUrls : [listingUrl];
}

export {
  canonicalizeUrlWithoutHash,
  detailPageCacheKey,
  canonicalizeComparableUrl,
  resolveHref,
  normalizeUrl,
  sourceAllowsUrl,
  pathnameMatchesPattern,
  urlMatchesEventPattern,
  getGenericDetailUrlRecencyHint,
  scoreGenericDetailUrl,
  extractConfiguredDetailUrls,
  extractGenericDetailUrls,
};
