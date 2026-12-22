import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseDottedDateRange } from '../dates.mjs';
import { stripTags } from '../html.mjs';
import { finalizeImageUrls } from '../images.mjs';
import { extractGenericDescription } from '../text-quality.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractZenbiDetailUrls(listingHtml, listingUrl) {
  const blocks = [...listingHtml.matchAll(/<article id="exhibition-\d+"[\s\S]*?<\/article>/gi)].map(
    (match) => match[0],
  );

  const matches = blocks
    .map((block) => ({
      url: normalizeUrl(block.match(/<a href="([^"]+)"/i)?.[1] ?? '', listingUrl),
      term: stripTags(block.match(/<div class="exTerm[\s\S]*?>([\s\S]*?)<\/div>/i)?.[1] ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase(),
    }))
    .filter((entry) => entry.url)
    .filter((entry) => /\/exhibition\//.test(new URL(entry.url).pathname));

  const preferred = matches.filter((entry) => /current|upcoming|開催中|開催予定/.test(entry.term));
  const urls = [
    ...new Set((preferred.length ? preferred : matches.slice(0, 2)).map((entry) => entry.url)),
  ];

  if (!urls.length) {
    throw new Error('Could not find ZENBI exhibition detail URLs on the listing page');
  }

  return urls;
}

function extractZenbiEvent(detailHtml, source, detailUrl) {
  const titleJa = stripTags(
    detailHtml.match(/<span class="exTitle">([\s\S]*?)<\/span>/i)?.[1] ?? '',
  );
  const titleEn = stripTags(
    detailHtml.match(/<span class="exTitle_en">([\s\S]*?)<\/span>/i)?.[1] ?? '',
  );
  const subtitleEn = stripTags(
    detailHtml.match(/<span class="exSubtitle_en">([\s\S]*?)<\/span>/i)?.[1] ?? '',
  );
  const exhibitionType = stripTags(
    detailHtml.match(/<span class="exCat_en">([\s\S]*?)<\/span>/i)?.[1] ?? '',
  );
  const title = [titleEn, subtitleEn].filter(Boolean).join(': ') || titleJa;

  if (!title) {
    throw new Error('Could not extract event title from ZENBI detail page');
  }

  const dateText =
    stripTags(detailHtml.match(/<span class="exPeriod">([\s\S]*?)<\/span>/i)?.[1] ?? '') ||
    'See source page';
  const description = stripTags(
    detailHtml.match(/<div class="exIntro(?:_en)?[^"]*">([\s\S]*?)<\/div>/i)?.[1] ??
      detailHtml.match(/<div class="exIntro[^"]*">([\s\S]*?)<\/div>/i)?.[1] ??
      '',
  );
  const hoursText =
    stripTags(detailHtml.match(/<p class="exOpen en">([\s\S]*?)<\/p>/i)?.[1] ?? '') || null;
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
  const parsedDates = parseDottedDateRange(dateText);

  return {
    title,
    categories: [
      ...new Set(['exhibition', 'museum', exhibitionType.toLowerCase()].filter(Boolean)),
    ],
    description: description || extractGenericDescription(detailHtml),
    institution_name: source.name,
    venue_name: source.name,
    address_text: source.address_text ?? source.name,
    directions_query: source.directions_query ?? `${source.name}, Kyoto`,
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

export { extractZenbiDetailUrls, extractZenbiEvent };
