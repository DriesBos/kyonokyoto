import {
  buildScheduleFields,
  normalizeDateOnly,
} from '../../../../packages/shared/event-schedule.mjs';
import { parseGenericDateRange, toDateInTimeZone } from '../dates.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';
import { extractTagAttribute } from '../html.mjs';

function extractHongKongPalaceMuseumDetailUrls(listingHtml) {
  const today = toDateInTimeZone(new Date(), 'Asia/Hong_Kong');
  const eventGroups = [
    ...listingHtml.matchAll(/eventData\[['"](?:special|thematic)['"]\]\s*=\s*(\[[\s\S]*?\]);/g),
  ].flatMap((match) => {
    try {
      return JSON.parse(match[1]);
    } catch {
      return [];
    }
  });

  return eventGroups
    .filter((event) => normalizeDateOnly(event?.end) >= today)
    .map((event) => event?.url)
    .filter(Boolean);
}

function extractHongKongPalaceMuseumEvent(detailHtml, source, detailUrl) {
  const extractedEvent = extractGenericEvent(
    detailHtml,
    { ...source, selectors: { ...source.selectors, date: [] } },
    detailUrl,
  );
  const imageUrls = (extractedEvent.image_urls ?? []).filter(
    (url) => !/\/(?:HKPM-MapThumbnail-|HKJC_YOTH_Iogo-)/i.test(url),
  );
  const event = {
    ...extractedEvent,
    title: extractedEvent.title.replace(/^Hong Kong Palace Museum\s*\|\s*/, '').trim(),
    primary_image_url: imageUrls[0] ?? null,
    image_urls: imageUrls,
  };
  const dateTag = [...detailHtml.matchAll(/<span\b[^>]*>/gi)]
    .map((match) => match[0])
    .find((tag) => /\bhkpm_label_tag\b/.test(extractTagAttribute(tag, 'class') ?? ''));
  const startDate = normalizeDateOnly(extractTagAttribute(dateTag ?? '', 'data-start'));
  const endDate = normalizeDateOnly(extractTagAttribute(dateTag ?? '', 'data-end'));
  if (!startDate) return event;

  const parsedDates = parseGenericDateRange(`${startDate} - ${endDate ?? startDate}`);
  return {
    ...event,
    date_text: `${startDate} - ${endDate ?? startDate}`,
    start_date: startDate,
    end_date: endDate ?? startDate,
    ...buildScheduleFields({ startDate, endDate }),
    calendar_starts_at: parsedDates.calendarStartsAt?.replace(/\+09:00$/, '+08:00') ?? null,
    calendar_ends_at: parsedDates.calendarEndsAt?.replace(/\+09:00$/, '+08:00') ?? null,
    _date_origin: 'source_specific',
    _date_parser: 'hkpm_data_attributes',
  };
}

export { extractHongKongPalaceMuseumDetailUrls, extractHongKongPalaceMuseumEvent };
