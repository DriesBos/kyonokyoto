import { extractGenericEvent } from '../generic-extractor.mjs';
import { extractClassBlock, stripTags } from '../html.mjs';
import { finalizeImageUrls } from '../images.mjs';

function extractMtkEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const descriptionBlock = extractClassBlock(detailHtml, 'ex__detail', 'div') ?? '';
  const description = [...descriptionBlock.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => stripTags(match[1]).replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .filter((value) => !/^[-–—]+$/.test(value))
    .filter((value) => !/^photo by\b/i.test(value))
    .join('\n\n');
  const sliderHtml =
    detailHtml.match(
      /<div class="ex__slider-main ex__slider">[\s\S]*?<div class="swiper-wrapper">([\s\S]*?)<\/div>\s*<\/div>/i,
    )?.[1] ??
    detailHtml.match(/<div class="swiper-wrapper">([\s\S]*?)<\/div>/i)?.[1] ??
    '';

  const sliderImageUrls = finalizeImageUrls(
    [...sliderHtml.matchAll(/<img[^>]+src="([^"]+)"/gi)].map((match) => ({
      url: match[1],
      source: 'mtk-swiper',
    })),
    detailUrl,
  );

  const firstImageUrl = sliderImageUrls[0] ?? null;

  return {
    ...event,
    description: description || event.description,
    primary_image_url: firstImageUrl,
    image_urls: firstImageUrl ? [firstImageUrl] : [],
  };
}

export { extractMtkEvent };
