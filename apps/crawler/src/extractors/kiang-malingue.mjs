import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseGenericDateRange } from '../dates.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';
import { extractTagAttribute, stripTags } from '../html.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractKiangMalingueHongKongDetailUrls(listingHtml, listingUrl) {
  return [...listingHtml.matchAll(/<article\b[^>]*\bArchive-entry\b[^>]*>[\s\S]*?<\/article>/gi)]
    .map((match) => match[0])
    .filter((article) => /10 Sik On Street, Wanchai, Hong Kong/i.test(article))
    .map((article) => extractTagAttribute(article.match(/<a\b[^>]*>/i)?.[0] ?? '', 'href'))
    .map((href) => normalizeUrl(href, listingUrl))
    .filter(Boolean);
}

function extractKiangMalingueEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const match = stripTags(detailHtml).match(
    /\[(\d{2})\.(\d{2})\.(\d{2})\s*[–-]\s*(\d{2})\.(\d{2})\.(\d{2})\]/,
  );
  if (!match) return event;

  const startDate = `20${match[3]}-${match[2]}-${match[1]}`;
  const endDate = `20${match[6]}-${match[5]}-${match[4]}`;
  const parsedDates = parseGenericDateRange(`${startDate} - ${endDate}`);
  return {
    ...event,
    date_text: match[0],
    start_date: startDate,
    end_date: endDate,
    ...buildScheduleFields({ startDate, endDate }),
    calendar_starts_at: parsedDates.calendarStartsAt?.replace(/\+09:00$/, '+08:00') ?? null,
    calendar_ends_at: parsedDates.calendarEndsAt?.replace(/\+09:00$/, '+08:00') ?? null,
    _date_origin: 'source_specific',
    _date_parser: 'kiang_malingue_short_dotted_range',
  };
}

export { extractKiangMalingueHongKongDetailUrls, extractKiangMalingueEvent };
