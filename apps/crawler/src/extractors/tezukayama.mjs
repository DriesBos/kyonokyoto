import { dedupeImageUrls } from '../../../../packages/shared/event-media.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';
import { selectElements } from '../html.mjs';
import { MAX_IMAGES_PER_EVENT, parseTagAttributes } from '../images.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractTezukayamaEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const galleryHtml = selectElements(detailHtml, '.p-event-gallery')[0] ?? '';
  const imageUrls = dedupeImageUrls(
    [...galleryHtml.matchAll(/<a\b[^>]*>/gi)]
      .map((match) => parseTagAttributes(match[0]))
      .filter((attributes) =>
        (attributes.class ?? '').split(/\s+/).includes('c-image-gallery-item'),
      )
      .map((attributes) => normalizeUrl(attributes.href, detailUrl))
      .filter(Boolean),
  ).slice(0, MAX_IMAGES_PER_EVENT);

  return {
    ...event,
    primary_image_url: imageUrls[0] ?? event.primary_image_url,
    image_urls: imageUrls.length ? imageUrls : event.image_urls,
  };
}

export { extractTezukayamaEvent };
