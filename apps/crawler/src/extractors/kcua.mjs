import { normalizeUrl } from '../urls.mjs';

function extractKcuaDetailUrls(listingHtml, listingUrl) {
  return [
    ...new Set(
      [...listingHtml.matchAll(/<a\b[^>]+href=(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi)]
        .filter((match) => /<img\b[^>]+(?:src|data-src)=(["'])[^"']+\1/i.test(match[3]))
        .map((match) => normalizeUrl(match[2], listingUrl))
        .filter(
          (url) => url && /\/(?:en\/)?archives\/20\d{2}\/\d+\/?$/i.test(new URL(url).pathname),
        ),
    ),
  ];
}

export { extractKcuaDetailUrls };
