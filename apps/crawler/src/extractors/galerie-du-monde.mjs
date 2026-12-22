import { extractGenericEvent } from '../generic-extractor.mjs';
import { extractMeta } from '../html.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractGalerieDuMondeEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  // Drop the leading square poster thumbnail, unless the og:image itself leads
  // (pages without a poster).
  const ogImageUrl = normalizeUrl(extractMeta(detailHtml, 'og:image') ?? '', detailUrl);
  const imageUrls = (event.image_urls ?? []).filter(
    (url, index) => index > 0 || url === ogImageUrl,
  );

  return {
    ...event,
    primary_image_url: imageUrls[0] ?? null,
    image_urls: imageUrls,
  };
}

export { extractGalerieDuMondeEvent };
