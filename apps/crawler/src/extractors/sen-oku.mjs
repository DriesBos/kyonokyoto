import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseDottedDateRange } from '../dates.mjs';
import { extractMeta, stripTags } from '../html.mjs';
import { finalizeImageUrls, sourceShouldSkipOgImages } from '../images.mjs';

function extractSenOkuDetailUrls(listingHtml, listingUrl) {
  const matches = [
    ...listingHtml.matchAll(/https:\/\/(?:www\.)?sen-oku\.or\.jp\/program\/[A-Za-z0-9_./-]+/g),
  ]
    .map((match) => new URL(match[0], listingUrl).toString())
    .filter((url) => /\/program\/[^/]+\/?$/.test(url));

  if (!matches.length) {
    throw new Error('Could not find Sen-Oku Hakukokan Museum detail URLs on the listing page');
  }

  return [...new Set(matches)];
}

function extractSenOkuAddress(accessHtml) {
  const postalCode = stripTags(accessHtml.match(/〒\s*&nbsp;\s*(\d{3}-\d{4})/i)?.[1] ?? '');
  const streetAddress = stripTags(
    accessHtml.match(/<div class="address">\s*〒[\s\S]*?<br>\s*([\s\S]*?)\s*<\/div>/i)?.[1] ?? '',
  );

  if (!postalCode && !streetAddress) return null;
  return [postalCode, streetAddress].filter(Boolean).join(' ');
}

function extractSenOkuEvent(detailHtml, source, detailUrl, context = {}) {
  const catchHtml =
    detailHtml.match(
      /<div class="catchArea wrap">[\s\S]*?<div class="catch">([\s\S]*?)<\/div>\s*<div class="dataSetList">/i,
    )?.[1] ?? '';
  const titleHtml =
    catchHtml.match(/<font\b[^>]*>([\s\S]*?)<\/font>/i)?.[1] ??
    catchHtml.replace(/<span\b[^>]*>[\s\S]*?<\/span>/gi, '');
  const title = stripTags(titleHtml);

  if (!title) {
    throw new Error('Could not extract event title from Sen-Oku Hakukokan Museum page');
  }

  const dateParts = [
    ...detailHtml.matchAll(/<span class="num">(\d{4}\.\d{1,2}\.\d{1,2})<\/span>/gi),
  ].map((match) => match[1]);
  const dateText =
    dateParts.length > 1
      ? `${dateParts[0]} - ${dateParts[1]}`
      : (dateParts[0] ?? 'See source page');
  const venueName =
    stripTags(detailHtml.match(/<div class="spot">([\s\S]*?)<\/div>/i)?.[1] ?? '') || source.name;
  const description = stripTags(
    detailHtml.match(/<div class="leadArea">\s*<p class="copy">\s*([\s\S]*?)<\/p>/i)?.[1] ??
      extractMeta(detailHtml, 'og:description') ??
      '',
  );

  const allImageUrls = finalizeImageUrls(
    [
      ...(sourceShouldSkipOgImages(source)
        ? []
        : [{ url: extractMeta(detailHtml, 'og:image'), source: 'og:image' }]),
      ...[...detailHtml.matchAll(/<img[^>]+src="([^"]*wp-content\/uploads[^"]+)"/gi)].map(
        (match) => ({
          url: match[1],
          source: 'img',
        }),
      ),
    ],
    detailUrl,
    { preserveOrder: true },
  );
  const uniqueImageUrls = allImageUrls.length > 1 ? allImageUrls.slice(0, -1) : allImageUrls;
  const parsedDates = parseDottedDateRange(dateText);
  const addressText =
    (context.accessHtml ? extractSenOkuAddress(context.accessHtml) : null) ??
    source.address_text ??
    source.name;

  return {
    title,
    categories: ['exhibition', 'museum'],
    description,
    institution_name: source.name,
    venue_name: venueName,
    address_text: addressText,
    directions_query: source.directions_query ?? 'https://maps.app.goo.gl/xh91N3FpPHUAhiqZA',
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
    primary_image_url: uniqueImageUrls[0] ?? null,
    image_urls: uniqueImageUrls,
    source_url: detailUrl,
  };
}

export { extractSenOkuDetailUrls, extractSenOkuAddress, extractSenOkuEvent };
