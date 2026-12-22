import { normalizeUrl } from '../urls.mjs';

function extractTenChanceryCurrentDetailUrls(listingHtml, listingUrl) {
  const currentStart = listingHtml.search(/id=(["'])exhibitions-grid-current\1/i);
  const currentHtml = currentStart === -1 ? listingHtml : listingHtml.slice(currentStart);
  const pastStart = currentHtml.search(/id=(["'])exhibitions-grid-past\1/i);
  const scopedHtml = pastStart === -1 ? currentHtml : currentHtml.slice(0, pastStart);

  return [...scopedHtml.matchAll(/<a\b[^>]+href=(["'])(.*?)\1/gi)]
    .map((match) => normalizeUrl(match[2], listingUrl))
    .filter(Boolean)
    .filter((url) => /\/exhibitions\/[^/]+\/overview\/$/i.test(new URL(url).pathname));
}

export { extractTenChanceryCurrentDetailUrls };
