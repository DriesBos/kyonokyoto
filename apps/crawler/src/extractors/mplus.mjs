import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseGenericDateRange } from '../dates.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';
import { extractTagAttribute, selectElements, stripTags } from '../html.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractMplusDetailUrls(listingHtml, listingUrl) {
  const currentStart = listingHtml.search(/\bid=(["'])current\1/i);
  const onlineStart = listingHtml.search(/\bid=(["'])online\1/i);
  if (currentStart === -1 || onlineStart <= currentStart) {
    throw new Error('Could not find M+ current/upcoming exhibition sections');
  }

  return [...listingHtml.slice(currentStart, onlineStart).matchAll(/<a\b[^>]*>/gi)]
    .filter((match) =>
      (extractTagAttribute(match[0], 'class') ?? '').split(/\s+/).includes('CommonExhibitionsItem'),
    )
    .map((match) => normalizeUrl(extractTagAttribute(match[0], 'href'), listingUrl))
    .filter(Boolean);
}

function extractMplusEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const dateHtml = selectElements(detailHtml, '.CommonDetails-title')[0] ?? '';
  const dateText = stripTags(dateHtml.replace(/<br\s*\/?>/gi, ' - '));
  const parsedDates = parseGenericDateRange(dateText);
  const isOngoing = /\bongoing\b/i.test(dateText);

  return {
    ...event,
    date_text: dateText,
    start_date: parsedDates.startDate,
    end_date: isOngoing ? null : parsedDates.endDate,
    ...buildScheduleFields({
      startDate: parsedDates.startDate,
      endDate: isOngoing ? null : parsedDates.endDate,
    }),
    ...(isOngoing
      ? {
          schedule_type: 'open_ended',
          occurrence_dates: [],
          schedule_segments: [
            { is_all_day: true, start_date: parsedDates.startDate, end_date: null },
          ],
        }
      : {}),
    calendar_starts_at: null,
    calendar_ends_at: null,
    _date_origin: 'source_specific_extractor',
    _date_parser: 'extractMplusEvent',
  };
}

export { extractMplusDetailUrls, extractMplusEvent };
