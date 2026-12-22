import { stripTags } from '../html.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractOsakaGeidaiDetailUrls(listingHtml, listingUrl) {
  const urls = [...listingHtml.matchAll(/<a\b[^>]+href=(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi)]
    .filter((match) => stripTags(match[3]).includes('アート・展覧会'))
    .map((match) => normalizeUrl(match[2], listingUrl))
    .filter(Boolean);

  return [...new Set(urls)];
}

export { extractOsakaGeidaiDetailUrls };
