import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseJapaneseDateRange } from '../dates.mjs';
import { extractMeta, extractSectionValue, stripTags } from '../html.mjs';
import { finalizeImageUrls } from '../images.mjs';

function extractKacDetailUrls(listingHtml, listingUrl) {
  return [
    ...new Set(
      [
        ...listingHtml.matchAll(
          /https:\/\/www\.kac\.or\.jp\/(?:en\/)?events\/(?!(?:month|archive|feed|page)\/)[\w-]+\//g,
        ),
      ].map((match) => new URL(match[0], listingUrl).toString()),
    ),
  ];
}

function extractKacEvent(detailHtml, source, detailUrl) {
  const titleMatch = detailHtml.match(/<h1 class="sectionTitle">([\s\S]*?)<\/h1>/i);
  const title = titleMatch ? stripTags(titleMatch[1]) : null;

  if (!title) {
    throw new Error('Could not extract event title from Kyoto Art Center detail page');
  }

  const dateText = extractSectionValue(detailHtml, '開催日時') ?? 'See source page';
  const venueName = extractSectionValue(detailHtml, '会場');
  const genre = extractSectionValue(detailHtml, 'ジャンル');
  const category = extractSectionValue(detailHtml, 'カテゴリー');
  const descriptionBlock =
    detailHtml.match(/<p><br>([\s\S]*?)<\/p>/i)?.[1] ??
    extractMeta(detailHtml, 'og:description') ??
    '';

  const imageUrls = finalizeImageUrls(
    [
      { url: extractMeta(detailHtml, 'og:image'), source: 'og:image' },
      ...[...detailHtml.matchAll(/<img[^>]+src="([^"]*wp-content\/uploads[^"]+)"/gi)].map(
        (match) => ({
          url: match[1],
          source: 'img',
        }),
      ),
    ],
    detailUrl,
  );
  const primaryImageUrl = imageUrls[0] ?? null;

  const categories = [
    ...new Set(
      [genre, category]
        .flatMap((value) => (value ? value.split(/[／/、,]/) : []))
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];

  const parsedDates = parseJapaneseDateRange(dateText);
  const addressText = venueName ?? source.address_text ?? source.name;
  const directionsQuery = source.directions_query ?? `${addressText} Kyoto`;

  return {
    title,
    categories,
    description: stripTags(descriptionBlock),
    institution_name: source.name,
    venue_name: venueName,
    address_text: addressText,
    directions_query: directionsQuery,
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
    primary_image_url: primaryImageUrl,
    image_urls: imageUrls,
    source_url: detailUrl,
  };
}

export { extractKacDetailUrls, extractKacEvent };
