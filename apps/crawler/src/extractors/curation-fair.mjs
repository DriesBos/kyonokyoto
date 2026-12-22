import { currentYearInTokyo } from '../../../../data/sources/source-config.mjs';
import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseGenericDateRange } from '../dates.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';
import { stripTags } from '../html.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractCurationFairDetailUrls(listingHtml, listingUrl, source) {
  const city = source.slug.replace('curation-fair-', '');
  const year = currentYearInTokyo();
  const announcementUrl = [
    ...listingHtml.matchAll(/<a\b[^>]+href=(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi),
  ]
    .map((match) => ({
      url: normalizeUrl(match[2], listingUrl),
      title: stripTags(match[3]).replace(/\s+/g, ' ').trim(),
    }))
    .find(
      ({ title }) =>
        /Announcement of CURATION\s*⇄\s*FAIR/iu.test(title) &&
        new RegExp(`\\b${city}\\b`, 'i').test(title) &&
        title.includes(year),
    )?.url;

  if (!announcementUrl) return [];
  return [
    normalizeUrl(source.event_info_urls?.[source.language] ?? announcementUrl, listingUrl),
  ].filter(Boolean);
}

function extractCurationFairEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const pageText = stripTags(detailHtml).replace(/\s+/g, ' ').trim();
  const dateText =
    pageText.match(/Dates:\s*[^.]{0,140}?20\d{2}/i)?.[0] ??
    pageText.match(/会期[：:]\s*20\d{2}年\d{1,2}月\d{1,2}日[^。]{0,80}?\d{1,2}日/u)?.[0] ??
    event.date_text;
  const parsedDates = parseGenericDateRange(dateText);
  const description = [...detailHtml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => stripTags(match[1]).replace(/\s+/g, ' ').trim())
    .filter((paragraph) => paragraph.length > 80)
    .slice(0, 2)
    .join('\n\n');

  return {
    ...event,
    title: source.name,
    description: description || event.description,
    date_text: dateText,
    start_date: parsedDates.startDate,
    end_date: parsedDates.endDate,
    ...buildScheduleFields({
      startDate: parsedDates.startDate,
      endDate: parsedDates.endDate,
    }),
    calendar_starts_at: parsedDates.calendarStartsAt,
    calendar_ends_at: parsedDates.calendarEndsAt,
    extraction_confidence: parsedDates.startDate ? 0.82 : event.extraction_confidence,
  };
}

export { extractCurationFairDetailUrls, extractCurationFairEvent };
