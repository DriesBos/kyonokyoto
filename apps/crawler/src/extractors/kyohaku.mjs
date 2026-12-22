import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseEnglishMonthDateRange } from '../dates.mjs';
import { stripTags } from '../html.mjs';
import { MAX_IMAGES_PER_EVENT, finalizeImageUrls } from '../images.mjs';
import { extractGenericDescription } from '../text-quality.mjs';
import { normalizeUrl, sourceAllowsUrl } from '../urls.mjs';

function extractKyohakuDetailUrls(listingHtml, listingUrl) {
  const matches = [...listingHtml.matchAll(/<a\b[^>]+href=(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi)]
    .map((match) => ({
      url: normalizeUrl(match[2], listingUrl),
      text: stripTags(match[3]).replace(/\s+/g, ' ').trim(),
    }))
    .filter((entry) => entry.url)
    .filter((entry) => /(Current|Upcoming)/i.test(entry.text))
    .filter((entry) => /Exhibition/i.test(entry.text))
    .filter((entry) =>
      sourceAllowsUrl(
        {
          allowed_domains: ['www.kyohaku.go.jp', 'kyohaku.go.jp'],
        },
        entry.url,
      ),
    )
    .filter((entry) => /\/exhibitions\//i.test(new URL(entry.url).pathname));

  const urls = [...new Set(matches.map((entry) => entry.url))];

  if (!urls.length) {
    throw new Error(
      'Could not find Kyoto National Museum exhibition detail URLs on the listing page',
    );
  }

  return urls.slice(0, 2);
}

function extractKyohakuEvent(detailHtml, source, detailUrl) {
  const title = stripTags(
    detailHtml.match(/<dt>Exhibition Title<\/dt>\s*<dd>\s*<p>([\s\S]*?)<\/p>/i)?.[1] ?? '',
  );

  if (!title) {
    throw new Error('Could not extract event title from Kyoto National Museum detail page');
  }

  const dateText =
    stripTags(detailHtml.match(/<dt>Period<\/dt>\s*<dd>\s*<p>([\s\S]*?)<\/p>/i)?.[1] ?? '')
      .split('\n')[0]
      .trim() || 'See source page';

  const descriptionSection =
    detailHtml.match(
      /<h2 class="titleBg gold large" id="Contents02">Description of Exhibition<\/h2>([\s\S]*?)(?:<div class="imgPosition">|<h3|<div class="wallBelt|<footer)/i,
    )?.[1] ?? '';

  const description = [...descriptionSection.matchAll(/<p>([\s\S]*?)<\/p>/gi)]
    .map((match) => stripTags(match[1]))
    .map((value) => value.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 3)
    .join('\n\n');

  const venueName =
    stripTags(detailHtml.match(/<dt>Venue<\/dt>\s*<dd>\s*<p>([\s\S]*?)<\/p>/i)?.[1] ?? '') ||
    source.name;

  const imageCandidates = [
    ...detailHtml.matchAll(/<img[^>]+src="([^"]*\/exhibitions\/[^"]+)"/gi),
  ].map((match) => ({
    url: match[1],
    source: 'img',
  }));
  const nonFlyerImageCandidates = imageCandidates.slice(1);
  const acceptedImageUrls = new Set(finalizeImageUrls(nonFlyerImageCandidates, detailUrl));
  const imageUrls = [
    ...new Set(
      nonFlyerImageCandidates
        .map((candidate) => normalizeUrl(candidate.url, detailUrl))
        .filter((url) => url && acceptedImageUrls.has(url)),
    ),
  ].slice(0, MAX_IMAGES_PER_EVENT);

  const parsedDates = parseEnglishMonthDateRange(dateText);

  return {
    title,
    categories: ['exhibition', 'museum', 'special-exhibition'],
    description: description || extractGenericDescription(detailHtml),
    institution_name: source.name,
    venue_name: venueName,
    address_text: source.address_text ?? source.name,
    directions_query: source.directions_query ?? `${source.name}, Kyoto`,
    date_text: dateText,
    start_date: parsedDates.startDate,
    end_date: parsedDates.endDate,
    start_time_text: '9:00-17:30',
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

export { extractKyohakuDetailUrls, extractKyohakuEvent };
