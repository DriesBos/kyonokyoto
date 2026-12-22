import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseGenericDateRange } from '../dates.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';
import { stripTags } from '../html.mjs';
import { extractGenericImageUrls } from '../images.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractIsseyMiyakeKuraDetailUrls(listingHtml, listingUrl) {
  return [
    ...listingHtml.matchAll(
      /<a\b[^>]*href=(['"])([^'"]*\/blogs\/kyotokura\/\d+)\1[^>]*class=(['"])[^'"]*\bnews\b[^'"]*\3[^>]*>([\s\S]*?)<\/a>/gi,
    ),
  ]
    .filter((match) =>
      /class=(['"])[^'"]*\b_tag\b[^'"]*\1[^>]*>\s*(?:ON VIEW|開催中)\s*</iu.test(match[4]),
    )
    .map((match) => normalizeUrl(match[2], listingUrl))
    .filter(Boolean);
}

function extractIsseyMiyakeKuraEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const heading =
    [...detailHtml.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)]
      .map((match) => stripTags(match[1]))
      .find((value) =>
        /20\d{2}\.\d{2}\.\d{2}\s*\|\s*ISSEY MIYAKE KYOTO\s*\|\s*KURA/i.test(value),
      ) ?? '';
  const dateText = heading.match(/20\d{2}\.\d{2}\.\d{2}/)?.[0] ?? event.date_text;
  const parsedDate = parseGenericDateRange(dateText);
  const startDate = parsedDate.startDate;
  const title = heading
    .replace(/^.*?20\d{2}\.\d{2}\.\d{2}\s*\|\s*ISSEY MIYAKE KYOTO\s*\|\s*KURA\s*/i, '')
    .trim();
  const imageUrls = extractGenericImageUrls(detailHtml, detailUrl, { includeOgImage: false })
    .filter((url) => /KURA_/i.test(url))
    .slice(0, 4);

  return {
    ...event,
    title: title || event.title,
    date_text: `${dateText} — ON VIEW`,
    start_date: startDate,
    end_date: null,
    ...buildScheduleFields({ startDate }),
    schedule_segments: startDate
      ? [{ is_all_day: true, start_date: startDate, end_date: null }]
      : [],
    calendar_starts_at: null,
    calendar_ends_at: null,
    primary_image_url: imageUrls[0] ?? event.primary_image_url,
    image_urls: imageUrls.length ? imageUrls : event.image_urls,
    extraction_confidence: 0.9,
    _date_origin: 'source_specific_extractor',
    _date_parser: parsedDate.parserId,
  };
}

export { extractIsseyMiyakeKuraDetailUrls, extractIsseyMiyakeKuraEvent };
