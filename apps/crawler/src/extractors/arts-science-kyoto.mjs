import {
  buildScheduleFields,
  normalizeDateOnly,
} from '../../../../packages/shared/event-schedule.mjs';
import { parseGenericDateRange, toJapanDate } from '../dates.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';
import { stripTags } from '../html.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractArtsScienceKyotoDetailUrls(listingHtml) {
  let events;
  try {
    events = JSON.parse(listingHtml);
  } catch {
    throw new Error('Could not parse ARTS&SCIENCE event API response');
  }
  if (!Array.isArray(events)) throw new Error('ARTS&SCIENCE event API did not return an array');

  const today = toJapanDate(new Date());
  return events
    .filter((event) =>
      /(?:\bKyoto\b|京都)/iu.test(
        JSON.stringify(event?.acf?.event_details?.repeater_event_details ?? []),
      ),
    )
    .filter((event) =>
      (event?.acf?.period ?? []).some((period) => {
        const registeredLocation =
          period?.location && typeof period.location === 'object'
            ? period.location.post_title
            : null;
        const unregisteredLocation =
          period?.location_unregistration && typeof period.location_unregistration === 'object'
            ? period.location_unregistration.title
            : null;
        const endDate = normalizeDateOnly(period?.endday);

        return (
          /(?:\bKyoto\b|京都)/iu.test(registeredLocation ?? unregisteredLocation ?? '') &&
          (!endDate || endDate >= today)
        );
      }),
    )
    .map((event) => normalizeUrl(event?.link, 'https://arts-science.com/events/'))
    .filter(Boolean);
}

function extractArtsScienceKyotoEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const rows = [
    ...detailHtml.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/gi),
  ].map((match) => ({
    heading: stripTags(match[1]).replace(/\s+/g, ' ').trim(),
    html: match[2],
    text: stripTags(match[2]).replace(/\s+/g, ' ').trim(),
  }));
  const kyotoRow =
    rows.find((row) => /^KYOTO$/iu.test(row.heading)) ??
    rows.find((row) => /(?:\bKyoto\b|京都)/iu.test(row.text));

  if (!kyotoRow) {
    return {
      ...event,
      _source_truth_warnings: [...(event._source_truth_warnings ?? []), 'venue_city_mismatch'],
    };
  }

  const dateText = kyotoRow.text;
  const parsedDates = parseGenericDateRange(dateText);
  const venueName =
    stripTags(kyotoRow.html.match(/<a\b[^>]*>([\s\S]*?)<\/a>/i)?.[1] ?? '') || source.name;

  return {
    ...event,
    venue_name: venueName,
    address_text: venueName,
    directions_query: `${venueName}, Kyoto`,
    date_text: dateText,
    start_date: parsedDates.startDate,
    end_date: parsedDates.endDate,
    ...buildScheduleFields({
      startDate: parsedDates.startDate,
      endDate: parsedDates.endDate,
    }),
    calendar_starts_at: parsedDates.calendarStartsAt,
    calendar_ends_at: parsedDates.calendarEndsAt,
    extraction_confidence: parsedDates.startDate ? 0.8 : event.extraction_confidence,
  };
}

export { extractArtsScienceKyotoDetailUrls, extractArtsScienceKyotoEvent };
