import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseGenericDateRange } from '../dates.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';

function extractLeicaKyotoEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const parsedDates = parseGenericDateRange(
    event.date_text.replace(/\s+to\s+/i, ' – ').replace(/[～〜]/g, ' – '),
  );

  return {
    ...event,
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

export { extractLeicaKyotoEvent };
