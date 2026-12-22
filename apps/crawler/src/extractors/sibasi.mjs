import { flattenTaxonomy } from '../../../../data/categories.mjs';
import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseSibasiDateRange } from '../dates.mjs';
import { stripTags } from '../html.mjs';
import { extractGenericImageUrls } from '../images.mjs';
import { extractGenericDescription } from '../text-quality.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractSibasiDetailUrls(listingPages, genericDetailLimit = 8) {
  const detailUrls = listingPages.flatMap(({ html, url }) => {
    const matches = [...html.matchAll(/<a\b[^>]+href=(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi)]
      .map((match) => ({
        url: normalizeUrl(match[2], url),
        text: stripTags(match[3]).replace(/\s+/g, ' ').trim(),
      }))
      .filter((entry) => entry.url)
      .filter((entry) => /\/20\d{2}\/\d{2}\/\d{2}\//.test(new URL(entry.url).pathname))
      .filter(
        (entry) =>
          !/追加チケット|予約開始|会場限定|ご案内|ありがとうございました|item list|items/i.test(
            entry.text,
          ),
      );

    return matches.map((entry) => entry.url);
  });

  return [...new Set(detailUrls)].slice(0, genericDetailLimit * 2);
}

function extractSibasiEvent(detailHtml, source, detailUrl) {
  const title = stripTags(detailHtml.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '')
    .replace(/\s*[–-]\s*sibasi$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!title) {
    throw new Error('Could not extract event title from Sibasi detail page');
  }

  const pageText = stripTags(detailHtml);
  const parsedDates = parseSibasiDateRange(pageText, detailUrl);
  const imageUrls = extractGenericImageUrls(detailHtml, detailUrl);

  return {
    title,
    categories: flattenTaxonomy(source.taxonomy),
    description: extractGenericDescription(detailHtml),
    institution_name: source.name,
    venue_name: source.name,
    address_text: source.address_text ?? source.name,
    directions_query: source.directions_query ?? `${source.name}, Kyoto`,
    date_text: parsedDates.dateText,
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
    calendar_starts_at: parsedDates.startDate ? `${parsedDates.startDate}T00:00:00+09:00` : null,
    calendar_ends_at: parsedDates.endDate ? `${parsedDates.endDate}T23:59:00+09:00` : null,
    primary_image_url: imageUrls[0] ?? null,
    image_urls: imageUrls,
    source_url: detailUrl,
  };
}

export { extractSibasiDetailUrls, extractSibasiEvent };
