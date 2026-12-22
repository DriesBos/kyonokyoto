import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseGenericDateRange } from '../dates.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';
import { stripTags } from '../html.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractTwentyOneDetailUrls(listingHtml, listingUrl) {
  const articleStart = listingHtml.search(/<article\b[^>]*class=(["'])[^"']*\bmainArea\b[^"']*\1/i);
  const scopedHtml = articleStart === -1 ? listingHtml : listingHtml.slice(articleStart);
  const cutoff = scopedHtml.search(
    /<section\b[^>]*id=(["'])(?:About|PrevProgram)\1|PAST PROGRAM|これまでのプログラム/iu,
  );
  const currentHtml = cutoff === -1 ? scopedHtml : scopedHtml.slice(0, cutoff);

  const urls = [...currentHtml.matchAll(/<a\b[^>]+href=(["'])(.*?)\1/gi)]
    .map((match) => normalizeUrl(match[2], listingUrl))
    .filter(Boolean)
    .filter((url) => {
      const parsed = new URL(url);
      return (
        (parsed.hostname === 'www.2121designsight.jp' ||
          parsed.hostname === '2121designsight.jp') &&
        /^\/(?:en\/)?(?:program|gallery3)\/[^/]+\/$/i.test(parsed.pathname)
      );
    });

  return [...new Set(urls)];
}

function extractTwentyOneDefinitionValue(detailHtml, labels) {
  for (const match of detailHtml.matchAll(
    /<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/gi,
  )) {
    const label = stripTags(match[1]).replace(/\s+/g, ' ').trim();
    if (labels.includes(label)) {
      return stripTags(match[2]).replace(/\s+/g, ' ').trim() || null;
    }
  }

  return null;
}

function extractTwentyOneHeadingTitle(detailHtml) {
  return (
    stripTags(
      detailHtml.match(
        /<div\b[^>]*class=(["'])[^"']*\bcntTtl\b[^"']*\1[^>]*>\s*<h3\b[^>]*>([\s\S]*?)<\/h3>/i,
      )?.[2] ?? '',
    )
      .replace(/\s+/g, ' ')
      .trim() || null
  );
}

function extractTwentyOneEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const title =
    extractTwentyOneDefinitionValue(detailHtml, ['Title', 'タイトル']) ??
    extractTwentyOneHeadingTitle(detailHtml) ??
    event.title;
  const dateText = extractTwentyOneDefinitionValue(detailHtml, ['Date', '会期']) ?? event.date_text;
  const parsedDates = parseGenericDateRange(dateText);

  return {
    ...event,
    title,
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

export {
  extractTwentyOneDetailUrls,
  extractTwentyOneDefinitionValue,
  extractTwentyOneHeadingTitle,
  extractTwentyOneEvent,
};
