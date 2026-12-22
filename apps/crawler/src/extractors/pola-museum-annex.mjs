import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseGenericDateRange } from '../dates.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';

function extractPolaMuseumAnnexEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const phases = [
    ...String(event.date_text ?? '').matchAll(
      /(?:前期|後期)[：:]\s*([\s\S]*?)(?=(?:前期|後期)[：:]|$)/gu,
    ),
  ]
    .map((match) => parseGenericDateRange(match[1]))
    .filter((phase) => phase.startDate && phase.endDate);
  const hasSplitSchedule = phases.length >= 2;
  const startDate = hasSplitSchedule ? phases[0].startDate : event.start_date;
  const endDate = hasSplitSchedule ? phases.at(-1).endDate : event.end_date;

  return {
    ...event,
    start_date: startDate,
    end_date: endDate,
    ...buildScheduleFields({ startDate, endDate }),
    ...(hasSplitSchedule
      ? {
          schedule_segments: phases.map((phase) => ({
            is_all_day: true,
            start_date: phase.startDate,
            end_date: phase.endDate,
          })),
        }
      : {}),
    calendar_starts_at: hasSplitSchedule ? phases[0].calendarStartsAt : event.calendar_starts_at,
    calendar_ends_at: hasSplitSchedule ? phases.at(-1).calendarEndsAt : event.calendar_ends_at,
    extraction_confidence: startDate && endDate ? 0.95 : 0.5,
    _date_origin: 'source_specific_extractor',
    _date_parser: hasSplitSchedule ? 'parseGenericDateRange:phases' : event._date_parser,
  };
}

export { extractPolaMuseumAnnexEvent };
