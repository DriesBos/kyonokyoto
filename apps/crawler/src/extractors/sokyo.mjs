import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseGenericDateRange } from '../dates.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';
import { extractMeta, selectorTextValues, selectorsFor, stripTags } from '../html.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractSokyoDetailUrls(listingHtml, listingUrl) {
  const sections = ['current', 'upcoming'].flatMap((status) => {
    const start = listingHtml.indexOf(`id="exhibitions-grid-${status}"`);
    if (start === -1) return [];
    const rest = listingHtml.slice(start);
    const next = rest.slice(1).search(/id="exhibitions-grid-(?:current|upcoming|past)"/i);
    return [next === -1 ? rest : rest.slice(0, next + 1)];
  });

  return [
    ...new Set(
      sections
        .flatMap((section) => [
          ...section.matchAll(/<a\b[^>]*href=(['"])([^'"]*\/exhibitions\/[^'"]+\/overview\/)\1/gi),
        ])
        .map((match) => normalizeUrl(match[2], listingUrl))
        .filter(Boolean)
        .map((url) => {
          const parsed = new URL(url);
          parsed.pathname = parsed.pathname.replace(
            /(\/exhibitions\/\d+)(?:-[^/]+)?\/overview\/$/i,
            '$1/overview/',
          );
          return parsed.toString();
        }),
    ),
  ];
}

function extractSokyoEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const sourceDateText =
    stripTags(
      detailHtml.match(
        /<span\b[^>]*class=(['"])[^'"]*\bsubtitle_date\b[^'"]*\1[^>]*>([\s\S]*?)<\/span>/i,
      )?.[2] ?? '',
    ) ||
    selectorTextValues(detailHtml, selectorsFor(source, 'date'))[0] ||
    '';
  const compactEnglishRange = sourceDateText.match(
    /^(\d{1,2})\s*-\s*(\d{1,2})\s+([A-Za-z]+)\s+(20\d{2})$/,
  );
  const parsedEnglishRange = compactEnglishRange
    ? parseGenericDateRange(
        `${compactEnglishRange[3]} ${compactEnglishRange[1]} - ${compactEnglishRange[3]} ${compactEnglishRange[2]}, ${compactEnglishRange[4]}`,
      )
    : null;
  const artistDescription = [...detailHtml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => stripTags(match[1]).replace(/\s+/g, ' ').trim())
    .find((text) => /^(?:出展作家|Artists?)\s*[：:]/iu.test(text));
  const primaryImageUrl = normalizeUrl(extractMeta(detailHtml, 'og:image'), detailUrl);

  return {
    ...event,
    description: artistDescription ?? event.description,
    primary_image_url: primaryImageUrl ?? event.primary_image_url,
    image_urls: primaryImageUrl ? [primaryImageUrl] : event.image_urls,
    ...(parsedEnglishRange?.startDate
      ? {
          date_text: sourceDateText,
          start_date: parsedEnglishRange.startDate,
          end_date: parsedEnglishRange.endDate,
          ...buildScheduleFields({
            startDate: parsedEnglishRange.startDate,
            endDate: parsedEnglishRange.endDate,
          }),
          calendar_starts_at: parsedEnglishRange.calendarStartsAt,
          calendar_ends_at: parsedEnglishRange.calendarEndsAt,
        }
      : {}),
  };
}

export { extractSokyoDetailUrls, extractSokyoEvent };
