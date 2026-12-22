import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseKyoceraDateRange } from '../dates.mjs';
import { extractClassBlock, extractDefinitionValue, extractMeta, stripTags } from '../html.mjs';
import { finalizeImageUrls } from '../images.mjs';

function extractKyoceraDetailUrls(listingHtml, listingUrl) {
  const matches = [
    ...listingHtml.matchAll(
      /(?:https:\/\/kyotocity-kyocera\.museum)?\/(?:en\/)?exhibition\/\d{8}-\d{8}/g,
    ),
  ].map((match) => new URL(match[0], listingUrl).toString());

  if (!matches.length) {
    throw new Error(
      'Could not find Kyoto City KYOCERA Museum of Art detail URLs on the listing page',
    );
  }

  return [...new Set(matches)];
}

function extractKyoceraFooterAddress(detailHtml) {
  const footerInfo = detailHtml.match(/<p class="footer_info">([\s\S]*?)<\/p>/i)?.[1];
  if (!footerInfo) return null;

  const lines = stripTags(footerInfo)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  return lines.find((line) => /\bKyoto\b/.test(line) && /\d{3}-\d{4}/.test(line)) ?? null;
}

function extractKyoceraEvent(detailHtml, source, detailUrl) {
  const titleBlock = extractClassBlock(detailHtml, 'exhibition_title', 'h1');
  const titleLines = titleBlock
    ? stripTags(titleBlock)
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
    : [];
  const title = titleLines[0] ?? null;

  if (!title) {
    throw new Error('Could not extract event title from Kyoto City KYOCERA Museum of Art page');
  }

  const subtitleBlocks = [
    ...detailHtml.matchAll(/<p class="exhibition_subTitle">([\s\S]*?)<\/p>/gi),
  ]
    .map((match) => stripTags(match[1]))
    .filter(Boolean);

  const dateText =
    stripTags(extractClassBlock(detailHtml, 'exhibition_date', 'p') ?? '') || 'See source page';
  const venueName =
    stripTags(extractClassBlock(detailHtml, 'exhibition_venue', 'p') ?? '')
      .replace(/^Venue\s*\[/i, '')
      .replace(/\]$/i, '')
      .trim() || null;
  const heading = stripTags(extractClassBlock(detailHtml, 'cont_heading', 'h3') ?? '');
  const descriptionHtml =
    detailHtml.match(
      /<div class="tab_cont_inner cont_col2 post_catch">[\s\S]*?<div class="cont_desc">([\s\S]*?)<\/div>/i,
    )?.[1] ??
    extractDefinitionValue(detailHtml, 'Period') ??
    extractMeta(detailHtml, 'og:description') ??
    '';

  const timeText = stripTags(extractDefinitionValue(detailHtml, 'Time') ?? '') || null;
  const mainContentHtml =
    detailHtml.match(
      /<main\b(?=[^>]*\bcontMain\b)(?=[^>]*\bcont_post\b)[^>]*>([\s\S]*?)<\/main>/i,
    )?.[1] ?? '';
  const allImageUrls = finalizeImageUrls(
    [
      ...[...mainContentHtml.matchAll(/<img[^>]+src="([^"]*wp-content\/uploads[^"]+)"/gi)].map(
        (match) => ({
          url: match[1],
          source: 'img',
        }),
      ),
    ],
    detailUrl,
  );
  const imageUrls = allImageUrls;
  const primaryImageUrl = imageUrls[0] ?? null;

  const normalizedCategories = [
    'exhibition',
    'museum',
    ...subtitleBlocks.map((value) => value.toLowerCase()),
  ];
  const categories = [...new Set(normalizedCategories.filter(Boolean))];
  const parsedDates = parseKyoceraDateRange(dateText);
  const addressText = extractKyoceraFooterAddress(detailHtml) ?? source.address_text ?? source.name;
  const directionsQuery =
    source.directions_query ??
    (venueName ? `${venueName}, ${source.name}, Kyoto` : `${source.name}, Kyoto`);

  return {
    title,
    categories,
    description: stripTags(`${heading}\n\n${descriptionHtml}`),
    institution_name: source.name,
    venue_name: venueName,
    address_text: addressText,
    directions_query: directionsQuery,
    date_text: dateText,
    start_date: parsedDates.startDate,
    end_date: parsedDates.endDate,
    start_time_text: timeText,
    end_time_text: null,
    is_all_day: !timeText,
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

export { extractKyoceraDetailUrls, extractKyoceraFooterAddress, extractKyoceraEvent };
