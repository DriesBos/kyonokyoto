import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseMomakDateRange } from '../dates.mjs';
import { stripTags } from '../html.mjs';
import { finalizeImageUrls } from '../images.mjs';

function extractMomakDetailUrls(listingHtml, listingUrl) {
  const matches = [...listingHtml.matchAll(/https:\/\/www\.momak\.go\.jp\/English\/\?p=(\d+)/g)]
    .map((match) => {
      const id = Number(match[1]);
      return id > 0 ? new URL(match[0], listingUrl).toString() : null;
    })
    .filter(Boolean);

  if (!matches.length) {
    throw new Error('Could not find MoMAK detail URLs on the listing page');
  }

  return [...new Set(matches)];
}

function extractMomakAddress(accessHtml) {
  const match = accessHtml.match(
    /<h3 class="access">The National Museum of Modern Art, Kyoto<\/h3>\s*<p>([\s\S]*?)<\/p>/i,
  );

  if (!match) return null;
  return stripTags(match[1]);
}

function extractMomakGoogleMapsUrl(accessHtml) {
  return (
    accessHtml.match(/<a class="map-link" href="([^"]+)"/i)?.[1] ??
    'https://www.google.com/maps/place/National+Museum+of+Modern+Art,+Kyoto'
  );
}

function extractMomakEvent(detailHtml, source, detailUrl, context = {}) {
  const scTitle = detailHtml.match(/<section id="scTitle"[\s\S]*?<\/section>/i)?.[0] ?? '';
  const scTitleParagraphs = [...scTitle.matchAll(/<p>([\s\S]*?)<\/p>/gi)].map((match) =>
    stripTags(match[1]),
  );
  const title = scTitleParagraphs[1] ?? '';

  if (!title) {
    throw new Error('Could not extract event title from MoMAK detail page');
  }

  const dateText =
    scTitleParagraphs.find((paragraph) => /\d{4}\.\d{2}\.\d{2}/.test(paragraph)) ??
    'See source page';

  const description = stripTags(
    detailHtml.match(/<div class="description">[\s\S]*?<p>([\s\S]*?)<\/p>/i)?.[1] ?? '',
  );

  const uniqueImageUrls = finalizeImageUrls(
    [
      {
        url: detailHtml.match(/<section id="scMainImg"[\s\S]*?<img src="([^"]+)"/i)?.[1],
        source: 'img',
      },
      ...[...detailHtml.matchAll(/<img src="([^"]*wp-content\/uploads[^"]+)"/gi)].map((match) => ({
        url: match[1],
        source: 'img',
      })),
    ],
    detailUrl,
  );

  const parsedDates = parseMomakDateRange(dateText);
  const addressText =
    (context.accessHtml ? extractMomakAddress(context.accessHtml) : null) ??
    source.address_text ??
    source.name;
  const directionsQuery =
    source.directions_query ?? extractMomakGoogleMapsUrl(context.accessHtml ?? '');

  return {
    title,
    categories: ['exhibition', 'museum', 'modern-art'],
    description,
    institution_name: source.name,
    venue_name: source.name,
    address_text: addressText,
    directions_query: directionsQuery,
    date_text: dateText,
    start_date: parsedDates.startDate,
    end_date: parsedDates.endDate,
    start_time_text: '10:00-18:00',
    end_time_text: null,
    is_all_day: true,
    timezone: 'Asia/Tokyo',
    ...buildScheduleFields({
      startDate: parsedDates.startDate,
      endDate: parsedDates.endDate,
    }),
    calendar_starts_at: parsedDates.calendarStartsAt,
    calendar_ends_at: parsedDates.calendarEndsAt,
    primary_image_url: uniqueImageUrls[0] ?? null,
    image_urls: uniqueImageUrls,
    source_url: detailUrl,
  };
}

export {
  extractMomakDetailUrls,
  extractMomakAddress,
  extractMomakGoogleMapsUrl,
  extractMomakEvent,
};
