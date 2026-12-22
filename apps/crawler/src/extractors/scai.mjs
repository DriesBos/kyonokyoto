import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import {
  extractYearFromUrl,
  parseEnglishSingleDate,
  parseGenericDateRange,
  parseJapaneseSingleDate,
} from '../dates.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';
import { decodeHtml, extractMeta, stripTags } from '../html.mjs';
import { finalizeImageUrls, sourceShouldSkipOgImages } from '../images.mjs';
import { normalizeUrl } from '../urls.mjs';

const scaiLocationLabels = {
  'scai-the-bathhouse': 'SCAI THE BATHHOUSE',
  'scai-piramide': 'SCAI PIRAMIDE',
  'scai-park': 'SCAI PARK',
};

function extractScaiDetailUrlsFor(slug) {
  return (listingHtml, listingUrl) => {
    const label = scaiLocationLabels[slug];
    if (!label) return [];

    const locationMenus = [
      ...listingHtml.matchAll(
        /<li\b[^>]*class=(["'])[^"']*\bdropdown-submenu\b[^"']*\1[^>]*>\s*<a\b[^>]*>([\s\S]*?)<\/a>\s*<ul\b[^>]*class=(["'])[^"']*\bdropdown-menu\b[^"']*\3[^>]*>([\s\S]*?)<\/ul>/gi,
      ),
    ];
    const menu = locationMenus.find(
      (match) => stripTags(match[2]).replace(/\s+/g, ' ').trim().toUpperCase() === label,
    )?.[4];
    if (!menu) return [];

    const urls = [...menu.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)]
      .filter((match) => /(Current|Upcoming|現在の企画展|次回の企画展)/i.test(stripTags(match[1])))
      .map((match) => match[1].match(/<a\b[^>]+href=(["'])(.*?)\1/i)?.[2] ?? null)
      .filter(Boolean)
      .map((href) => normalizeUrl(href, listingUrl))
      .filter(Boolean)
      .filter((url) => {
        const parsed = new URL(url);
        return (
          (parsed.hostname === 'www.scaithebathhouse.com' ||
            parsed.hostname === 'scaithebathhouse.com') &&
          /\/(?:en|ja)\/exhibitions\/20\d{2}\//.test(parsed.pathname)
        );
      });

    return [...new Set(urls)];
  };
}

function parseScaiOpenEndedDateRange(dateText, detailUrl) {
  const inferredYear = extractYearFromUrl(detailUrl);
  const cleaned = decodeHtml(dateText)
    .replace(/\([^)]*\)/g, '')
    .replace(
      /\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon|Tue|Tues|Wed|Thu|Thur|Thurs|Fri|Sat|Sun)\.?,?\s+/gi,
      '',
    )
    .replace(/&#8211;|–|—|－|ー/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

  const englishMatch = cleaned.match(/^(\d{1,2})\s+([A-Za-z]+)\s*-\s*$/);
  const japaneseMatch = cleaned.match(/^(?:(20\d{2})年)?(\d{1,2})月(\d{1,2})日\s*-\s*$/u);
  const parsedStart = englishMatch
    ? parseEnglishSingleDate(`${englishMatch[1]} ${englishMatch[2]} ${inferredYear ?? ''}`)
    : japaneseMatch
      ? parseJapaneseSingleDate(
          `${japaneseMatch[1] ?? inferredYear}年${japaneseMatch[2]}月${japaneseMatch[3]}日`,
        )
      : null;
  const startDate = parsedStart?.startDate ?? null;

  return {
    startDate,
    endDate: null,
    calendarStartsAt: null,
    calendarEndsAt: null,
    openEnded: Boolean(startDate),
    parserId: startDate ? 'parseScaiOpenEndedDateRange' : null,
  };
}

function parseScaiDateRange(dateText, detailUrl) {
  const openEnded = parseScaiOpenEndedDateRange(dateText, detailUrl);
  if (openEnded.startDate) return openEnded;

  return parseGenericDateRange(dateText);
}

function extractScaiTitleInfo(detailHtml) {
  const titleInfoStart = detailHtml.search(/class=(["'])[^"']*\btitle_info\b[^"']*\1/i);
  const titleInfoHtml =
    titleInfoStart === -1 ? detailHtml : detailHtml.slice(titleInfoStart, titleInfoStart + 5000);
  const title = stripTags(titleInfoHtml.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  const dateText = stripTags(
    titleInfoHtml.match(
      /<div\b[^>]*class=(["'])[^"']*\bduration\b[^"']*\1[^>]*>([\s\S]*?)<\/div>/i,
    )?.[2] ?? '',
  )
    .replace(/\s+/g, ' ')
    .trim();

  return { title, dateText };
}

function extractScaiEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const titleInfo = extractScaiTitleInfo(detailHtml);
  const title = titleInfo.title || event.title;
  const dateText = titleInfo.dateText || event.date_text;
  const parsedDates = parseScaiDateRange(dateText, detailUrl);
  const scheduleFields = buildScheduleFields({
    startDate: parsedDates.startDate,
    endDate: parsedDates.endDate,
  });
  const sourceFirstImageUrl = sourceShouldSkipOgImages(source)
    ? null
    : (finalizeImageUrls(
        [{ url: extractMeta(detailHtml, 'og:image'), source: 'og:image' }],
        detailUrl,
        { preserveOrder: true },
      )[0] ?? null);
  const firstImageUrl =
    sourceFirstImageUrl ?? event.image_urls?.[0] ?? event.primary_image_url ?? null;

  return {
    ...event,
    title,
    date_text: dateText,
    primary_image_url: firstImageUrl,
    image_urls: firstImageUrl ? [firstImageUrl] : [],
    start_date: parsedDates.startDate,
    end_date: parsedDates.endDate,
    ...scheduleFields,
    ...(parsedDates.openEnded
      ? {
          schedule_segments: [
            {
              is_all_day: true,
              start_date: parsedDates.startDate,
              end_date: null,
            },
          ],
        }
      : {}),
    calendar_starts_at: parsedDates.calendarStartsAt,
    calendar_ends_at: parsedDates.calendarEndsAt,
    extraction_confidence: parsedDates.startDate ? 0.78 : event.extraction_confidence,
    _date_origin: 'source_specific_extractor',
    _date_parser: parsedDates.parserId ?? 'parseGenericDateRange',
  };
}

export {
  scaiLocationLabels,
  extractScaiDetailUrlsFor,
  parseScaiOpenEndedDateRange,
  parseScaiDateRange,
  extractScaiTitleInfo,
  extractScaiEvent,
};
