import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseEnglishDayMonthYearRange } from '../dates.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';
import { extractMeta, stripTags } from '../html.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractKyotographieFestivalSchedule(planHtml) {
  const pageText = stripTags(planHtml).replace(/\s+/g, ' ').trim();
  const match = pageText.match(
    /KYOTOGRAPHIE\s+(20\d{2})\s+runs from\s+(?:(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+)?(\d{1,2})\s+([A-Za-z]+)\s+to\s+(?:(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+)?(\d{1,2})\s+([A-Za-z]+)/i,
  );

  if (!match) {
    return {
      dateText: null,
      startDate: null,
      endDate: null,
      calendarStartsAt: null,
      calendarEndsAt: null,
    };
  }

  const [, year, startWeekday, startDay, startMonth, endWeekday, endDay, endMonth] = match;
  const dateText = `${startWeekday ? `${startWeekday} ` : ''}${startDay} ${startMonth} - ${endWeekday ? `${endWeekday} ` : ''}${endDay} ${endMonth}, ${year}`;
  const parsedDates = parseEnglishDayMonthYearRange(
    `${startDay} ${startMonth} ${year} - ${endDay} ${endMonth} ${year}`,
  );

  return {
    dateText,
    ...parsedDates,
  };
}

function extractKyotographieEvent(detailHtml, source, detailUrl, sourceContext = {}) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const imageUrls = (event.image_urls ?? []).slice(0, 3);
  const festivalSchedule = sourceContext.festivalSchedule ?? {};
  const hasFestivalSchedule = Boolean(festivalSchedule.startDate && festivalSchedule.endDate);

  return {
    ...event,
    date_text: hasFestivalSchedule ? festivalSchedule.dateText : event.date_text,
    start_date: hasFestivalSchedule ? festivalSchedule.startDate : event.start_date,
    end_date: hasFestivalSchedule ? festivalSchedule.endDate : event.end_date,
    ...buildScheduleFields({
      startDate: hasFestivalSchedule ? festivalSchedule.startDate : event.start_date,
      endDate: hasFestivalSchedule ? festivalSchedule.endDate : event.end_date,
    }),
    calendar_starts_at: hasFestivalSchedule
      ? festivalSchedule.calendarStartsAt
      : event.calendar_starts_at,
    calendar_ends_at: hasFestivalSchedule
      ? festivalSchedule.calendarEndsAt
      : event.calendar_ends_at,
    primary_image_url: imageUrls[0] ?? null,
    image_urls: imageUrls,
    extraction_confidence: hasFestivalSchedule ? 0.45 : event.extraction_confidence,
  };
}

// Program pages list the lead artist's square portrait under the hero image. The generic
// scorer prefers that larger square, so programs sharing an artist (Thomas Bangalter in
// 2027) all got the same portrait. og:image is each program's own hero image.
function extractKyotophonieEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const ogImage = extractMeta(detailHtml, 'og:image');
  const ogImageUrl = ogImage ? normalizeUrl(ogImage, detailUrl) : null;
  const firstImageUrl = ogImageUrl || (event.image_urls?.[0] ?? null);

  return {
    ...event,
    primary_image_url: firstImageUrl,
    image_urls: firstImageUrl ? [firstImageUrl] : [],
  };
}

export { extractKyotographieFestivalSchedule, extractKyotographieEvent, extractKyotophonieEvent };
