import { extractGenericEvent } from '../generic-extractor.mjs';
import { selectElements, stripTags } from '../html.mjs';

// SAMAC's info table starts with a Title row on special exhibitions, but the permanent
// exhibition page starts with Dates ("throughout the year"), so fall back to its <h4> title.
function samacUntitledTableFallbackTitle(detailHtml) {
  const firstRow = selectElements(detailHtml, 'table.exhibition_info tr')[0];
  if (!firstRow) return null;

  const label = stripTags(firstRow.match(/<th\b[^>]*>([\s\S]*?)<\/th>/i)?.[1] ?? '').trim();
  if (/^(title|展覧会名|タイトル)$/i.test(label)) return null;

  const heading = stripTags(detailHtml.match(/<h4\b[^>]*>([\s\S]*?)<\/h4>/i)?.[1] ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return heading || null;
}

function extractSamacEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const firstImageUrl = event.image_urls?.[0] ?? event.primary_image_url ?? null;
  const fallbackTitle = samacUntitledTableFallbackTitle(detailHtml);

  return {
    ...event,
    ...(fallbackTitle ? { title: fallbackTitle } : {}),
    primary_image_url: firstImageUrl,
    image_urls: firstImageUrl ? [firstImageUrl] : [],
  };
}

export { samacUntitledTableFallbackTitle, extractSamacEvent };
