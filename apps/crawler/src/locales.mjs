import { extractTagAttribute, stripTags } from './html.mjs';
import {
  canonicalizeComparableUrl,
  canonicalizeUrlWithoutHash,
  resolveHref,
  sourceAllowsUrl,
} from './urls.mjs';

function normalizeLocaleCode(value) {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'jp' || normalized.startsWith('ja')) return 'ja';
  if (normalized.startsWith('en')) return 'en';
  return null;
}

function getSourceLocale(source) {
  return normalizeLocaleCode(source?.language) ?? 'ja';
}

function getNativeLocales(source) {
  const configuredNativeLocales = Array.isArray(source?.capabilities?.native_locales)
    ? source.capabilities.native_locales.map(normalizeLocaleCode).filter(Boolean)
    : [];

  if (configuredNativeLocales.length) {
    return [...new Set(configuredNativeLocales)];
  }

  const localeConfigs = Object.entries(source?.locales ?? {})
    .filter(([, config]) => Array.isArray(config?.start_urls) && config.start_urls.some(Boolean))
    .map(([locale]) => normalizeLocaleCode(locale))
    .filter(Boolean);

  return [...new Set([getSourceLocale(source), ...localeConfigs])];
}

function sourceHasNativeLocale(source, locale) {
  const normalizedLocale = normalizeLocaleCode(locale);
  if (!normalizedLocale) return false;

  return getNativeLocales(source).includes(normalizedLocale);
}

function shouldMachineTranslateMissingLocales(source) {
  return source?.capabilities?.machine_translate_missing_locales !== false;
}

function getLocalizedSourceName(source, locale) {
  const normalizedLocale = normalizeLocaleCode(locale) ?? getSourceLocale(source);
  const names = source?.names && typeof source.names === 'object' ? source.names : {};
  const localizedName = names[normalizedLocale] ?? source?.[`name_${normalizedLocale}`] ?? null;

  return typeof localizedName === 'string' && localizedName.trim()
    ? localizedName.trim()
    : source?.name;
}

function withSourceLocaleConfig(source, locale) {
  const normalizedLocale = normalizeLocaleCode(locale) ?? getSourceLocale(source);
  const localeConfig = source?.locales?.[normalizedLocale] ?? null;

  if (!localeConfig) {
    return {
      ...source,
      language: normalizedLocale,
      name: getLocalizedSourceName(source, normalizedLocale),
    };
  }

  return {
    ...source,
    language: normalizedLocale,
    name: getLocalizedSourceName(source, normalizedLocale),
    start_urls: localeConfig.start_urls?.some(Boolean)
      ? localeConfig.start_urls
      : source.start_urls,
    event_page_patterns: localeConfig.event_page_patterns?.length
      ? localeConfig.event_page_patterns
      : source.event_page_patterns,
  };
}

function detectLocaleFromLink({ tag = '', href = '', text = '' }) {
  const hreflang = normalizeLocaleCode(extractTagAttribute(tag, 'hreflang'));
  if (hreflang) return hreflang;

  const lang = normalizeLocaleCode(extractTagAttribute(tag, 'lang'));
  if (lang) return lang;

  const combined = `${extractTagAttribute(tag, 'aria-label') ?? ''} ${
    extractTagAttribute(tag, 'title') ?? ''
  } ${stripTags(text)}`.trim();

  if (/(^|\b)(english|eng|en)(\b|$)/i.test(combined)) return 'en';
  if (/(日本語|Japanese|(^|\b)(ja|jp)(\b|$))/i.test(combined)) return 'ja';

  try {
    const parsed = new URL(href);
    const pathParts = parsed.pathname
      .split('/')
      .map((part) => part.toLowerCase())
      .filter(Boolean);
    if (pathParts.some((part) => ['en', 'eng', 'english'].includes(part))) {
      return 'en';
    }
    if (pathParts.some((part) => ['ja', 'jp', 'jpn', 'japanese'].includes(part))) {
      return 'ja';
    }
    const langParam = normalizeLocaleCode(
      parsed.searchParams.get('lang') ??
        parsed.searchParams.get('locale') ??
        parsed.searchParams.get('language'),
    );
    if (langParam) return langParam;
  } catch {
    return null;
  }

  return null;
}

function extractLocaleUrlsFromHtml(html, pageUrl) {
  const localeUrls = {};

  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0];
    const rel = extractTagAttribute(tag, 'rel') ?? '';
    if (!/\balternate\b/i.test(rel)) continue;

    const href = resolveHref(extractTagAttribute(tag, 'href'), pageUrl);
    if (!href) continue;

    const locale = detectLocaleFromLink({ tag, href });
    if (locale && href !== canonicalizeUrlWithoutHash(pageUrl)) {
      localeUrls[locale] ??= href;
    }
  }

  for (const match of html.matchAll(
    /<a\b[^>]*href\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)[^>]*>[\s\S]*?<\/a>/gi,
  )) {
    const anchorHtml = match[0];
    const tag = anchorHtml.match(/^<a\b[^>]*>/i)?.[0] ?? '';
    const href = resolveHref(extractTagAttribute(tag, 'href'), pageUrl);
    if (!href || href === canonicalizeUrlWithoutHash(pageUrl)) continue;

    const locale = detectLocaleFromLink({
      tag,
      href,
      text: anchorHtml.replace(/^<a\b[^>]*>|<\/a>$/gi, ''),
    });
    if (locale) localeUrls[locale] ??= href;
  }

  return localeUrls;
}

function inferAlternateLocaleUrlFromConfig(detailUrl, source, sourceLocale, targetLocale) {
  const sourceConfig = source?.locales?.[sourceLocale];
  const targetConfig = source?.locales?.[targetLocale];
  const sourceStartUrls = sourceConfig?.start_urls?.filter(Boolean) ?? [];
  const targetStartUrls = targetConfig?.start_urls?.filter(Boolean) ?? [];

  if (!sourceStartUrls.length || !targetStartUrls.length) return null;

  const detail = new URL(detailUrl);

  for (const sourceStartUrl of sourceStartUrls) {
    for (const targetStartUrl of targetStartUrls) {
      try {
        const sourceStart = new URL(sourceStartUrl);
        const targetStart = new URL(targetStartUrl);

        if (detail.hostname !== sourceStart.hostname) continue;
        if (sourceStart.hostname !== targetStart.hostname) continue;

        const sourcePath = sourceStart.pathname.replace(/\/+$/, '/') || '/';
        const targetPath = targetStart.pathname.replace(/\/+$/, '/') || '/';

        if (!detail.pathname.startsWith(sourcePath)) continue;

        const inferred = new URL(detail.toString());
        inferred.hostname = targetStart.hostname;
        inferred.pathname = `${targetPath}${detail.pathname.slice(sourcePath.length)}`.replace(
          /\/{2,}/g,
          '/',
        );
        return canonicalizeUrlWithoutHash(inferred.toString());
      } catch {
        continue;
      }
    }
  }

  return null;
}

function getUrlPathParts(url) {
  try {
    return new URL(url).pathname.split('/').filter(Boolean);
  } catch {
    return [];
  }
}

function isUsableNativeLocaleUrl(detailUrl, alternateUrl, source = null) {
  if (!alternateUrl || alternateUrl === canonicalizeUrlWithoutHash(detailUrl)) {
    return false;
  }

  if (source?.allowed_domains?.length) {
    if (!sourceAllowsUrl(source, alternateUrl)) return false;
  } else {
    try {
      if (new URL(detailUrl).hostname !== new URL(alternateUrl).hostname) return false;
    } catch {
      return false;
    }
  }

  const detailParts = getUrlPathParts(detailUrl);
  const alternateParts = getUrlPathParts(alternateUrl);

  if (detailParts.length > 1 && alternateParts.length <= 1) {
    return false;
  }

  // A header language switch often points at the other locale's listing page,
  // unless the listing page is itself the event page.
  if (source?.crawl_hints?.listing_is_detail) return true;
  const listingUrls = [
    ...(source?.start_urls ?? []),
    ...Object.values(source?.locales ?? {}).flatMap((locale) => locale?.start_urls ?? []),
  ];
  const comparableAlternate = canonicalizeComparableUrl(alternateUrl);
  if (listingUrls.some((url) => canonicalizeComparableUrl(url) === comparableAlternate)) {
    return false;
  }

  return true;
}

function nativeLocaleEventMatchesCanonical(canonicalEvent, nativeEvent) {
  for (const field of ['start_date', 'end_date']) {
    if (canonicalEvent?.[field] && canonicalEvent[field] !== nativeEvent?.[field]) {
      return false;
    }
  }

  return true;
}

export {
  normalizeLocaleCode,
  getSourceLocale,
  getNativeLocales,
  sourceHasNativeLocale,
  shouldMachineTranslateMissingLocales,
  getLocalizedSourceName,
  withSourceLocaleConfig,
  detectLocaleFromLink,
  extractLocaleUrlsFromHtml,
  inferAlternateLocaleUrlFromConfig,
  getUrlPathParts,
  isUsableNativeLocaleUrl,
  nativeLocaleEventMatchesCanonical,
};
