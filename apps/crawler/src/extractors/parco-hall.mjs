import { extractGenericEvent } from '../generic-extractor.mjs';
import { extractMeta } from '../html.mjs';
import { finalizeImageUrls, sourceShouldSkipOgImages } from '../images.mjs';

function extractParcoHallEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const sourceFirstImageUrl = sourceShouldSkipOgImages(source)
    ? null
    : (finalizeImageUrls(
        [{ url: extractMeta(detailHtml, 'og:image'), source: 'og:image' }],
        detailUrl,
        { preserveOrder: true },
      )[0] ?? null);
  const firstImageUrl = sourceFirstImageUrl ?? event.image_urls?.[0] ?? null;

  return {
    ...event,
    primary_image_url: firstImageUrl,
    image_urls: firstImageUrl ? [firstImageUrl] : [],
  };
}

export { extractParcoHallEvent };
