import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import {
  parseEnglishMonthDateRangeWithOptionalStartYear,
  parseGenericDateRange,
} from '../dates.mjs';
import { extractMeta, selectorTextValues, stripTags } from '../html.mjs';
import { finalizeImageUrls } from '../images.mjs';
import { extractGenericDescription } from '../text-quality.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractTakaIshiiDetailUrls(listingHtml, listingUrl) {
  const kyotoLocationPattern =
    /taka\s+ishii\s+gallery\s+kyoto|kyoto\s*\(yada-cho\)|yada-cho|タカ・イシイギャラリー\s*京都|京都(?:矢田町)?/i;
  const sectionMatches = [...listingHtml.matchAll(/<section\b[^>]*>([\s\S]*?)<\/section>/gi)];
  const matches = sectionMatches
    .filter((sectionMatch) => kyotoLocationPattern.test(stripTags(sectionMatch[0])))
    .flatMap((sectionMatch) => [...sectionMatch[0].matchAll(/<a\b[^>]+href=(["'])(.*?)\1/gi)])
    .map((match) => normalizeUrl(match[2], listingUrl))
    .filter(Boolean)
    .filter((url) => /\/(?:en\/)?archives\/\d+\/?$/.test(new URL(url).pathname));

  if (!matches.length) {
    throw new Error('Could not find Taka Ishii Gallery Kyoto detail URLs on the listing page');
  }

  return [...new Set(matches)];
}

function extractTakaIshiiEvent(detailHtml, source, detailUrl) {
  const title = stripTags(
    selectorTextValues(detailHtml, ['.heading02'])[0] ??
      detailHtml.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i)?.[1] ??
      extractMeta(detailHtml, 'og:title') ??
      '',
  )
    .replace(/\s*[|｜/].*$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!title) {
    throw new Error('Could not extract event title from Taka Ishii Gallery detail page');
  }

  const pageText = stripTags(detailHtml);
  const dateText =
    pageText.match(/(?:Dates|会期)\s*[:：]\s*([^\n]+)/i)?.[1]?.trim() ?? 'See source page';
  const locationText = pageText.match(/Location:\s*([^\n]+)/i)?.[1]?.trim() ?? source.name;
  const appointmentText = pageText.match(/Appointment required\.[^\n]*/i)?.[0] ?? null;
  const description = extractGenericDescription(detailHtml);
  const imageUrls = finalizeImageUrls(
    [
      ...[...detailHtml.matchAll(/<img[^>]+src="([^"]*wp-content\/uploads[^"]+)"/gi)].map(
        (match) => ({
          url: match[1],
          source: 'img',
        }),
      ),
    ],
    detailUrl,
  );
  // Same-month ("Oct 3 – 31, 2026") and Japanese ("2026年10月3日（土） – 31日（土）")
  // ranges fall through to the shared generic parser.
  const englishDates = parseEnglishMonthDateRangeWithOptionalStartYear(dateText);
  const parsedDates = englishDates.startDate ? englishDates : parseGenericDateRange(dateText);

  return {
    title,
    categories: ['exhibition', 'gallery'],
    description: appointmentText ? `${appointmentText}\n\n${description}`.trim() : description,
    institution_name: source.name,
    venue_name: locationText,
    address_text: source.address_text ?? locationText,
    directions_query: source.directions_query ?? `${locationText}, Kyoto`,
    date_text: dateText,
    start_date: parsedDates.startDate,
    end_date: parsedDates.endDate,
    start_time_text: null,
    end_time_text: null,
    is_all_day: true,
    timezone: 'Asia/Tokyo',
    ...buildScheduleFields({
      startDate: parsedDates.startDate,
      endDate: parsedDates.endDate,
    }),
    calendar_starts_at: parsedDates.calendarStartsAt,
    calendar_ends_at: parsedDates.calendarEndsAt,
    primary_image_url: imageUrls[0] ?? null,
    image_urls: imageUrls,
    source_url: detailUrl,
  };
}

export { extractTakaIshiiDetailUrls, extractTakaIshiiEvent };
