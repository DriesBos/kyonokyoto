import { flattenTaxonomy } from '../../../../data/categories.mjs';
import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseGenericDateRange, toDateOnly } from '../dates.mjs';
import { stripTags } from '../html.mjs';
import { extractGenericImageUrls } from '../images.mjs';

function extractChushinDetailUrls(listingHtml, listingUrl) {
  const canonicalUrl = new URL(listingUrl);
  canonicalUrl.hash = '';
  const sections = [...listingHtml.matchAll(/<section\b[^>]*\bid=(["'])(exh\d{3,})\1[^>]*>/gi)]
    .map((match) => match[2])
    .filter(Boolean);

  return [...new Set(sections)].map((sectionId) => `${canonicalUrl.toString()}#${sectionId}`);
}

function extractChushinSectionHtml(detailHtml, sectionId) {
  const escapedId = sectionId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const sectionPattern = new RegExp(
    `<section\\b[^>]*\\bid=(["'])${escapedId}\\1[^>]*>[\\s\\S]*?(?=<section\\b|</main>|$)`,
    'i',
  );

  return detailHtml.match(sectionPattern)?.[0] ?? null;
}

function parseChushinDateRange(dateText) {
  const cleaned = dateText.normalize('NFKC').replace(/\s+/g, ' ');
  const range = cleaned.match(
    /(\d{4})年(\d{1,2})月(\d{1,2})日[\s\S]{0,20}?[~～〜\-－][\s\S]{0,20}?(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日/u,
  );

  if (!range) {
    return parseGenericDateRange(dateText);
  }

  const [, sy, sm, sd, maybeEndYear, em, ed] = range;
  const ey = maybeEndYear ?? sy;
  const startDate = toDateOnly(sy, sm, sd);
  const endDate = toDateOnly(ey, em, ed);

  return {
    startDate,
    endDate,
    calendarStartsAt: `${startDate}T10:00:00+09:00`,
    calendarEndsAt: `${endDate}T17:00:00+09:00`,
  };
}

function extractChushinEvent(detailHtml, source, detailUrl) {
  const sectionId = new URL(detailUrl).hash.replace(/^#/, '');
  const sectionHtml = sectionId ? extractChushinSectionHtml(detailHtml, sectionId) : null;
  const eventHtml = sectionHtml ?? detailHtml;
  const rawTitle = eventHtml.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i)?.[1] ?? source.name;
  const title = stripTags(rawTitle.replace(/<rt\b[^>]*>[\s\S]*?(?:<\/rt>|<\/ruby>)/gi, ''))
    .replace(/\s*終了\s*$/u, '')
    .replace(/\s+/g, ' ')
    .trim();
  const dateText = stripTags(
    eventHtml.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i)?.[1] ?? 'See source page',
  )
    .replace(/\s+/g, ' ')
    .trim();
  const parsedDates = parseChushinDateRange(dateText);
  const description = [...eventHtml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => stripTags(match[1]).replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n');
  const imageUrls = extractGenericImageUrls(eventHtml, detailUrl);
  const directionsQuery = source.directions_query ?? `${source.name}, Kyoto`;

  return {
    external_id: sectionId,
    title,
    categories: flattenTaxonomy(source.taxonomy),
    description,
    institution_name: source.name,
    venue_name: source.name,
    address_text: source.address_text ?? source.name,
    directions_query: directionsQuery,
    date_text: dateText,
    start_date: parsedDates.startDate,
    end_date: parsedDates.endDate,
    start_time_text: null,
    end_time_text: null,
    is_all_day: true,
    timezone: 'Asia/Tokyo',
    ...buildScheduleFields({
      startDate: parsedDates.startDate,
      endDate: parsedDates.endDate,
    }),
    calendar_starts_at: parsedDates.calendarStartsAt,
    calendar_ends_at: parsedDates.calendarEndsAt,
    primary_image_url: imageUrls[0] ?? null,
    image_urls: imageUrls,
    source_url: detailUrl,
    extraction_confidence: sectionHtml ? 0.78 : 0.35,
  };
}

export {
  extractChushinDetailUrls,
  extractChushinSectionHtml,
  parseChushinDateRange,
  extractChushinEvent,
};
