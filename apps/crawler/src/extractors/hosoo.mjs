import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseEnglishDayMonthYearRange } from '../dates.mjs';
import { extractMeta, stripTags } from '../html.mjs';
import { finalizeImageUrls } from '../images.mjs';
import { extractGenericDescription } from '../text-quality.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractHosooDetailUrls(listingHtml, listingUrl) {
  const matches = [...listingHtml.matchAll(/<a\b[^>]+href=(["'])(.*?)\1/gi)]
    .map((match) => normalizeUrl(match[2], listingUrl))
    .filter(Boolean)
    .filter((url) => /\/(?:en\/)?exhibitions\/[^/]+\/?$/.test(new URL(url).pathname));

  if (!matches.length) {
    throw new Error('Could not find HOSOO exhibition detail URLs on the listing page');
  }

  return [...new Set(matches)];
}

function extractHosooEvent(detailHtml, source, detailUrl) {
  const title = stripTags(
    detailHtml.match(/<div class="c-title">[\s\S]*?<h3 class="title">([\s\S]*?)<\/h3>/i)?.[1] ??
      extractMeta(detailHtml, 'og:title') ??
      '',
  )
    .replace(/\s*[|｜-]\s*HOSOO GALLERY$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!title) {
    throw new Error('Could not extract event title from HOSOO detail page');
  }

  const subtitle = stripTags(detailHtml.match(/<p class="subtitle">([\s\S]*?)<\/p>/i)?.[1] ?? '');
  const dateText =
    stripTags(
      detailHtml.match(/<dt class="term">Dates<\/dt><dd class="desc">([\s\S]*?)<\/dd>/i)?.[1] ?? '',
    ) || 'See source page';
  const hoursText =
    stripTags(
      detailHtml.match(/<dt class="term">Hours<\/dt><dd class="desc">([\s\S]*?)<\/dd>/i)?.[1] ?? '',
    ) || null;
  const venueName =
    stripTags(
      detailHtml.match(/<dt class="term">Venue<\/dt><dd class="desc">([\s\S]*?)<\/dd>/i)?.[1] ?? '',
    ) || source.name;

  const description = [...detailHtml.matchAll(/<p class="cmt">([\s\S]*?)<\/p>/gi)]
    .map((match) => stripTags(match[1]).replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 4)
    .join('\n\n');

  const imageUrls = finalizeImageUrls(
    [
      { url: extractMeta(detailHtml, 'og:image'), source: 'og:image' },
      ...[
        ...detailHtml.matchAll(/<img\b[^>]+(?:src|data-src)="([^"]*\/img\/exhibitions\/[^"]+)"/gi),
      ]
        .map((match) => match[1])
        .filter((url) => !/\/profile[_-]/i.test(url))
        .map((url) => ({
          url,
          source: 'img',
        })),
    ],
    detailUrl,
  );

  const parsedDates = parseEnglishDayMonthYearRange(dateText);
  const categories = ['exhibition', 'gallery'];
  if (subtitle) categories.push(subtitle.toLowerCase());

  return {
    title,
    categories: [...new Set(categories.filter(Boolean))],
    description: description || extractGenericDescription(detailHtml),
    institution_name: source.name,
    venue_name: venueName,
    address_text: venueName,
    directions_query: source.directions_query ?? `${venueName}, Kyoto`,
    date_text: dateText,
    start_date: parsedDates.startDate,
    end_date: parsedDates.endDate,
    start_time_text: hoursText,
    end_time_text: null,
    is_all_day: !hoursText,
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

export { extractHosooDetailUrls, extractHosooEvent };
