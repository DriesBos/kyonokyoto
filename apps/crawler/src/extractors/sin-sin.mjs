import { extractGenericEvent } from '../generic-extractor.mjs';
import { extractTagAttribute } from '../html.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractSinSinListingPoster(sourceContext, detailUrl) {
  for (const listingPage of sourceContext.listingPages ?? []) {
    for (const match of listingPage.html.matchAll(/<a\b[^>]*>\s*<img\b[^>]*>/gi)) {
      const href = normalizeUrl(extractTagAttribute(match[0], 'href'), listingPage.url);
      if (href !== normalizeUrl(detailUrl, listingPage.url)) continue;

      return normalizeUrl(extractTagAttribute(match[0], 'src'), listingPage.url);
    }
  }

  return null;
}

function extractSinSinEvent(detailHtml, source, detailUrl, sourceContext = {}) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const imageUrl =
    extractSinSinListingPoster(sourceContext, detailUrl) ??
    event.image_urls?.[0] ??
    event.primary_image_url ??
    null;

  return {
    ...event,
    primary_image_url: imageUrl,
    image_urls: imageUrl ? [imageUrl] : [],
  };
}

export { extractSinSinListingPoster, extractSinSinEvent };
