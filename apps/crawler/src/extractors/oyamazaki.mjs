import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseGenericDateRange, toDateOnly } from '../dates.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';
import { decodeHtml } from '../html.mjs';
import { extractConfiguredImageUrls } from '../images.mjs';

function extractOyamazakiEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const articleImageUrls = extractConfiguredImageUrls(detailHtml, detailUrl, {
    ...source,
    selectors: {
      ...(source.selectors ?? {}),
      images: '.p-exhibitionArticle img',
    },
  });
  // Main-site articles lead with the flyer, so skip it there. The temporary
  // 30th-anniversary site has no .p-exhibitionArticle and leads with the key visual.
  const imageUrls = articleImageUrls.length
    ? articleImageUrls.slice(1)
    : (event.image_urls ?? []).slice(0, 6);
  const normalizedDateText = event.date_text.replace(/\bto\b/gi, ' - ');
  const parsedDates = parseOyamazakiDateRange(normalizedDateText);
  const hasParsedDates = Boolean(parsedDates.startDate || parsedDates.endDate);

  return {
    ...event,
    start_date: hasParsedDates ? parsedDates.startDate : event.start_date,
    end_date: hasParsedDates ? parsedDates.endDate : event.end_date,
    ...(hasParsedDates
      ? buildScheduleFields({
          startDate: parsedDates.startDate,
          endDate: parsedDates.endDate,
        })
      : {}),
    calendar_starts_at: hasParsedDates ? parsedDates.calendarStartsAt : event.calendar_starts_at,
    calendar_ends_at: hasParsedDates ? parsedDates.calendarEndsAt : event.calendar_ends_at,
    primary_image_url: imageUrls[0] ?? null,
    image_urls: imageUrls,
    extraction_confidence: 0.55,
  };
}

function parseOyamazakiDateRange(dateText) {
  const normalized = decodeHtml(dateText)
    .replace(/\s+/g, ' ')
    .replace(/[‐‑‒–—―〜～－]/g, '-')
    .trim();
  const japaneseRange = normalized.match(
    /(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日[^-]{0,30}-\s*(?:(\d{4})年)?\s*(\d{1,2})月\s*(\d{1,2})日/u,
  );

  if (japaneseRange) {
    const [, sy, sm, sd, explicitEy, em, ed] = japaneseRange;
    const inferredEndYear = explicitEy ?? (Number(em) < Number(sm) ? String(Number(sy) + 1) : sy);
    const startDate = toDateOnly(sy, sm, sd);
    const endDate = toDateOnly(inferredEndYear, em, ed);

    return {
      startDate,
      endDate,
      calendarStartsAt: `${startDate}T10:00:00+09:00`,
      calendarEndsAt: `${endDate}T17:00:00+09:00`,
    };
  }

  return parseGenericDateRange(normalized);
}

export { extractOyamazakiEvent, parseOyamazakiDateRange };
