import { normalizeUrl } from '../urls.mjs';

function extractVillepinCurrentDetailUrls(listingHtml, listingUrl) {
  // The Hong Kong page heads its first section "Upcoming Exhibitions" when nothing is on view.
  const currentStart = listingHtml.search(/(?:Current|Upcoming) Exhibitions/i);
  const currentHtml = currentStart === -1 ? listingHtml : listingHtml.slice(currentStart);
  const pastStart = currentHtml.search(/Past Exhibitions/i);
  const scopedHtml = pastStart === -1 ? currentHtml : currentHtml.slice(0, pastStart);

  return [...scopedHtml.matchAll(/<a\b[^>]+href=(["'])(.*?)\1/gi)]
    .map((match) => normalizeUrl(match[2], listingUrl))
    .filter(Boolean)
    .filter((url) => new URL(url).hostname.endsWith('villepinart.com'));
}

export { extractVillepinCurrentDetailUrls };
