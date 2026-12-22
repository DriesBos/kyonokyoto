import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseGenericDateRange } from '../dates.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';
import { extractTagAttribute, stripTags } from '../html.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractKitanoDetailUrls(listingHtml, listingUrl) {
  return [
    ...listingHtml.matchAll(
      /<div\b[^>]*class=(['"])[^'"]*\bwrapper\b[^'"]*\1[^>]*id=(['"])(\d{9})\2/gi,
    ),
  ].map((match) => `${listingUrl}#${match[3]}`);
}

function extractKitanoEvent(detailHtml, source, detailUrl) {
  const eventId = new URL(detailUrl).hash.slice(1);
  const start = detailHtml.search(
    new RegExp(
      `<div\\b[^>]*class=(['"])[^'"]*\\bwrapper\\b[^'"]*\\1[^>]*id=(['"])${eventId}\\2`,
      'i',
    ),
  );
  const rest = start === -1 ? '' : detailHtml.slice(start);
  const next = rest
    .slice(1)
    .search(/<div\b[^>]*class=(['"])[^'"]*\bwrapper\b[^'"]*\1[^>]*id=(['"])\d{9}\2/i);
  const eventHtml = next === -1 ? rest : rest.slice(0, next + 1);
  const title = stripTags(eventHtml.match(/<h5\b[^>]*>([\s\S]*?)<\/h5>/i)?.[1] ?? '');
  const dateText = stripTags(
    eventHtml.match(/<h5\b[^>]*>[\s\S]*?<\/h5>\s*<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? '',
  );
  const parsedDates = parseGenericDateRange(dateText);
  const description = stripTags(
    eventHtml.match(/<div\b[^>]*class=(['"])[^'"]*\bmt-3\b[^'"]*\1[^>]*>([\s\S]*?)<\/div>/i)?.[2] ??
      '',
  );
  const imageTag = eventHtml.match(/<img\b[^>]*>/i)?.[0] ?? '';
  const imageUrl = normalizeUrl(extractTagAttribute(imageTag, 'src'), detailUrl);

  return {
    ...extractGenericEvent(eventHtml, source, detailUrl),
    external_id: eventId,
    title,
    description,
    date_text: dateText,
    start_date: parsedDates.startDate,
    end_date: parsedDates.endDate,
    ...buildScheduleFields({ startDate: parsedDates.startDate, endDate: parsedDates.endDate }),
    calendar_starts_at: parsedDates.calendarStartsAt,
    calendar_ends_at: parsedDates.calendarEndsAt,
    primary_image_url: imageUrl,
    image_urls: imageUrl ? [imageUrl] : [],
    extraction_confidence: 0.95,
  };
}

export { extractKitanoDetailUrls, extractKitanoEvent };
