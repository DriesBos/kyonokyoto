import { flattenTaxonomy } from '../../../../data/categories.mjs';
import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { extractBestDateText, parseDottedDateRange, toDateOnly } from '../dates.mjs';
import { decodeHtml, stripTags } from '../html.mjs';
import { parseTagAttributes } from '../images.mjs';
import { extractGenericDescription } from '../text-quality.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractKoenKyotoDetailUrls(_listingHtml, listingUrl) {
  return [listingUrl];
}

function extractKoenMainHtml(detailHtml) {
  return detailHtml.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? detailHtml;
}

function parseKoenDateRange(dateText) {
  const cleaned = decodeHtml(dateText)
    .replace(/[～〜–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  const match = cleaned.match(
    /(20\d{2})[./](\d{1,2})[./](\d{1,2})(?:\([^)]*\))?\s*-\s*(?:(20\d{2})[./])?(?:(\d{1,2})[./])?(\d{1,2})(?:\([^)]*\))?/u,
  );

  if (!match) return parseDottedDateRange(cleaned);

  const [, sy, sm, sd, explicitEy, explicitEm, ed] = match;
  const ey = explicitEy ?? sy;
  const em = explicitEm ?? sm;
  const startDate = toDateOnly(sy, sm, sd);
  const endDate = toDateOnly(ey, em, ed);
  const timeMatch = cleaned.match(/(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/);
  const startTime = timeMatch?.[1] ?? '11:00';
  const endTime = timeMatch?.[2] ?? '18:00';

  return {
    startDate,
    endDate,
    startTime,
    endTime,
    calendarStartsAt: `${startDate}T${startTime}:00+09:00`,
    calendarEndsAt: `${endDate}T${endTime}:00+09:00`,
  };
}

function extractKoenImageUrls(mainHtml, detailUrl) {
  return [
    ...new Set(
      [...mainHtml.matchAll(/<img\b[^>]*>/gi)]
        .map((match) => {
          const attributes = parseTagAttributes(match[0]);
          const rawUrl =
            attributes.src ??
            attributes['data-src'] ??
            attributes['data-original'] ??
            attributes['data-lazy-src'] ??
            null;
          return rawUrl ? normalizeUrl(decodeHtml(rawUrl), detailUrl) : null;
        })
        .filter(Boolean),
    ),
  ];
}

function extractKoenEvent(detailHtml, source, detailUrl) {
  const mainHtml = extractKoenMainHtml(detailHtml);
  const lines = stripTags(mainHtml)
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const title =
    lines.find(
      (line) =>
        !/^event information$/i.test(line) &&
        !/^開催日時\s*[:：]/u.test(line) &&
        !/^開催場所\s*[:：]/u.test(line) &&
        !/^〒?\d{3}-\d{4}/.test(line),
    ) ?? source.name;
  const dateText =
    lines.find((line) => /^開催日時\s*[:：]/u.test(line)) ??
    lines.find((line) => parseKoenDateRange(line).startDate) ??
    extractBestDateText(mainHtml, detailUrl);
  const parsedDates = parseKoenDateRange(dateText);
  const description = lines
    .filter((line) => !/^event information$/i.test(line))
    .filter((line) => line !== title)
    .join('\n');
  const imageUrls = extractKoenImageUrls(mainHtml, detailUrl);
  const directionsQuery = source.directions_query ?? `${source.name}, Kyoto`;

  return {
    title,
    categories: flattenTaxonomy(source.taxonomy),
    description: description || extractGenericDescription(mainHtml),
    institution_name: source.name,
    venue_name: source.name,
    address_text: source.address_text ?? source.name,
    directions_query: directionsQuery,
    date_text: dateText,
    start_date: parsedDates.startDate,
    end_date: parsedDates.endDate,
    start_time_text: parsedDates.startTime ?? null,
    end_time_text: parsedDates.endTime ?? null,
    is_all_day: !parsedDates.startTime,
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
    extraction_confidence: parsedDates.startDate ? 0.82 : 0.4,
  };
}

export {
  extractKoenKyotoDetailUrls,
  extractKoenMainHtml,
  parseKoenDateRange,
  extractKoenImageUrls,
  extractKoenEvent,
};
