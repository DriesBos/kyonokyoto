import { extractTagAttribute } from '../html.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractJpsHongKongDetailUrls(listingHtml, listingUrl) {
  return [...listingHtml.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)]
    .filter((match) => /\bexhibition-item\b/i.test(match[1]))
    .filter((match) => !/\bPAST\b/i.test(match[1]))
    .filter((match) => /exhibition-location[^>]*>\s*Hong Kong\s*</i.test(match[2]))
    .map((match) => extractTagAttribute(`<a ${match[1]}>`, 'href'))
    .map((href) => normalizeUrl(href, listingUrl))
    .filter(Boolean);
}

export { extractJpsHongKongDetailUrls };
