import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { toDateOnly } from '../dates.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';
import { decodeHtml, extractMeta } from '../html.mjs';

function getKankakariPublishedYear(detailHtml) {
  const publishedYear =
    extractMeta(detailHtml, 'article:published_time')?.match(/^(20\d{2})-/)?.[1] ??
    detailHtml.match(/"datePublished"\s*:\s*"(20\d{2})-/)?.[1];

  return publishedYear ? Number(publishedYear) : null;
}

function cleanKankakariTitle(rawTitle, dateIndex = -1) {
  const title = decodeHtml(rawTitle).replace(/\s+/g, ' ').trim();

  return (
    (dateIndex > 0 ? title.slice(0, dateIndex) : title).replace(/\s*[-–—]\s*$/u, '').trim() || title
  );
}

function parseKankakariDateRange(text, fallbackYear = null) {
  const normalized = decodeHtml(text)
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[−–—〜～－]/g, '-')
    .trim();
  const pattern =
    /(?:(20\d{2})\s*[.\/年]\s*)?(\d{1,2})\s*[.\/月]\s*(\d{1,2})(?:日)?\s*(?:[a-z]{3,}|[日月火水木金土](?:曜)?(?:日)?)?\s*-\s*(?:(?:(20\d{2})\s*[.\/年]\s*)?(\d{1,2})\s*[.\/月]\s*)?(\d{1,2})(?:日)?/iu;
  const match = normalized.match(pattern);

  if (!match) return null;

  const [fullMatch, explicitStartYear, sm, sd, explicitEndYear, maybeEndMonth, ed] = match;
  const startMonth = Number(sm);
  const startDay = Number(sd);
  const endMonth = maybeEndMonth ? Number(maybeEndMonth) : startMonth;
  const endDay = Number(ed);
  const startYear = Number(explicitStartYear ?? fallbackYear);

  if (!Number.isFinite(startYear)) return null;

  const endYear = explicitEndYear
    ? Number(explicitEndYear)
    : endMonth < startMonth
      ? startYear + 1
      : startYear;
  const startDate = toDateOnly(startYear, startMonth, startDay);
  const endDate = toDateOnly(endYear, endMonth, endDay);

  return {
    dateText: `${startDate} - ${endDate}`,
    startDate,
    endDate,
    calendarStartsAt: `${startDate}T13:00:00+09:00`,
    calendarEndsAt: `${endDate}T18:00:00+09:00`,
    matchIndex: match.index ?? -1,
    matchedText: fullMatch,
  };
}

function extractKankakariEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const firstImageUrl = event.image_urls?.[0] ?? null;
  const rawTitle =
    decodeHtml(extractMeta(detailHtml, 'og:title') ?? '') || event.title || source.name;
  const publishedYear = getKankakariPublishedYear(detailHtml);
  const dateCandidates = [event.description, rawTitle, event.title, detailUrl].filter(Boolean);
  const rawTitleDate = parseKankakariDateRange(rawTitle, publishedYear);
  const parsedDates =
    dateCandidates
      .map((candidate) => parseKankakariDateRange(candidate, publishedYear))
      .find(Boolean) ?? null;
  const cleanTitle = cleanKankakariTitle(rawTitle, rawTitleDate?.matchIndex);

  return {
    ...event,
    title: cleanTitle,
    ...(parsedDates
      ? {
          date_text: parsedDates.dateText,
          start_date: parsedDates.startDate,
          end_date: parsedDates.endDate,
          calendar_starts_at: parsedDates.calendarStartsAt,
          calendar_ends_at: parsedDates.calendarEndsAt,
          ...buildScheduleFields({
            startDate: parsedDates.startDate,
            endDate: parsedDates.endDate,
          }),
        }
      : {}),
    primary_image_url: firstImageUrl,
    image_urls: firstImageUrl ? [firstImageUrl] : [],
  };
}

export {
  getKankakariPublishedYear,
  cleanKankakariTitle,
  parseKankakariDateRange,
  extractKankakariEvent,
};
