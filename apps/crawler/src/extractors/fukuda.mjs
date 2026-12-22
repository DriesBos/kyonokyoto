import { MIN_EVENT_MEDIA_SOURCE_HEIGHT_PX } from '../../../../packages/shared/event-media.mjs';
import { flattenTaxonomy } from '../../../../data/categories.mjs';
import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { extractBestDateText, parseGenericDateRange, parseJapaneseDateRange } from '../dates.mjs';
import { decodeHtml, extractMeta, selectElements, stripTags } from '../html.mjs';
import {
  extractGenericImageUrls,
  finalizeImageUrls,
  getImageAttributeDimensions,
  parseTagAttributes,
} from '../images.mjs';
import { extractGenericDescription } from '../text-quality.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractFukudaDetailUrls(listingHtml, listingUrl) {
  const sectionHtml =
    listingHtml.match(/<section\b[^>]*id="exArv"[^>]*>([\s\S]*?)<\/section>/i)?.[1] ?? '';
  if (!sectionHtml) return [];

  return [
    ...new Set(
      [
        ...sectionHtml.matchAll(
          /<article\b[^>]*class="[^"]*\bpostbox\b[^"]*"[^>]*>([\s\S]*?)<\/article>/gi,
        ),
      ]
        .map((match) => match[1].match(/<a\b[^>]+href=(["'])(.*?)\1/i)?.[2])
        .map((href) => (href ? normalizeUrl(href, listingUrl) : null))
        .filter(Boolean)
        .filter((url) => /\/(?:en\/)?exhibition\/\d+/.test(new URL(url).pathname)),
    ),
  ];
}

function extractFukudaListingUrlsBySchedule(listingHtml, listingUrl) {
  const sectionHtml =
    listingHtml.match(/<section\b[^>]*id="exArv"[^>]*>([\s\S]*?)<\/section>/i)?.[1] ?? '';

  return [
    ...sectionHtml.matchAll(
      /<article\b[^>]*class="[^"]*\bpostbox\b[^"]*"[^>]*>([\s\S]*?)<\/article>/gi,
    ),
  ].flatMap((match) => {
    const href = match[1].match(/<a\b[^>]+href=(["'])(.*?)\1/i)?.[2];
    const url = href ? normalizeUrl(href, listingUrl) : null;
    const dates = parseFukudaDateRange(stripTags(match[1]).replace(/\s+/g, ' '));
    return url && dates?.startDate ? [[`${dates.startDate}|${dates.endDate}`, url]] : [];
  });
}

function extractFukudaTableValue(detailHtml, labels) {
  for (const rowMatch of detailHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const rowHtml = rowMatch[1];
    const header = stripTags(rowHtml.match(/<th\b[^>]*>([\s\S]*?)<\/th>/i)?.[1] ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!labels.some((label) => header.toLowerCase().includes(label.toLowerCase()))) {
      continue;
    }

    const valueHtml = rowHtml.match(/<td\b[^>]*>([\s\S]*?)<\/td>/i)?.[1] ?? '';
    const value = stripTags(valueHtml)
      .split('\n')
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .find(Boolean);
    if (value) return value;
  }

  return null;
}

function parseFukudaEnglishDateRange(dateText) {
  const months = {
    january: '01',
    february: '02',
    march: '03',
    april: '04',
    may: '05',
    june: '06',
    july: '07',
    august: '08',
    september: '09',
    october: '10',
    november: '11',
    december: '12',
  };
  const cleaned = decodeHtml(dateText)
    .replace(/\([^)]*\)/g, '')
    .replace(/[–—～〜]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  const match = cleaned.match(
    /([A-Za-z]+)\s+(\d{1,2})(?:,\s*)?\s*(\d{4})?\s*-\s*([A-Za-z]+)\s+(\d{1,2})(?:,\s*)?\s*(\d{4})/i,
  );
  if (!match) return null;

  const [, startMonthName, startDay, maybeStartYear, endMonthName, endDay, endYear] = match;
  const startMonth = months[startMonthName.toLowerCase()];
  const endMonth = months[endMonthName.toLowerCase()];
  const startYear = maybeStartYear ?? endYear;
  if (!startMonth || !endMonth) return null;

  const startDate = `${startYear}-${startMonth}-${String(startDay).padStart(2, '0')}`;
  const endDate = `${endYear}-${endMonth}-${String(endDay).padStart(2, '0')}`;

  return {
    startDate,
    endDate,
    calendarStartsAt: `${startDate}T10:00:00+09:00`,
    calendarEndsAt: `${endDate}T17:00:00+09:00`,
  };
}

function parseFukudaDateRange(dateText) {
  const normalized = decodeHtml(dateText)
    .replace(/(\d{4})年\s+/g, '$1年')
    .replace(/\s+/g, ' ')
    .trim();
  const japaneseDates = parseJapaneseDateRange(normalized);
  if (japaneseDates.startDate) return japaneseDates;

  const englishDates = parseFukudaEnglishDateRange(normalized);
  if (englishDates?.startDate) return englishDates;

  return parseGenericDateRange(normalized);
}

function extractFukudaHeroImage(detailHtml, detailUrl) {
  const styleImage = detailHtml.match(
    /id="eyeVisual"[^>]+style=(["'])[^"']*url\((["']?)(.*?)\2\)[^"']*\1/i,
  )?.[3];
  const imageUrls = [
    styleImage ? normalizeUrl(styleImage, detailUrl) : null,
    extractMeta(detailHtml, 'og:image')
      ? normalizeUrl(extractMeta(detailHtml, 'og:image'), detailUrl)
      : null,
    ...extractGenericImageUrls(detailHtml, detailUrl, { includeOgImage: false }),
  ].filter(Boolean);

  return imageUrls[0] ?? null;
}

function extractFukudaEvent(detailHtml, source, detailUrl) {
  const title =
    extractFukudaTableValue(detailHtml, ['タイトル', 'Title']) ??
    stripTags(
      detailHtml.match(/<h1\b[^>]*class="[^"]*\btitle\b[^"]*"[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? '',
    ) ??
    source.name;
  const dateText =
    extractFukudaTableValue(detailHtml, ['会期', 'Dates']) ??
    extractBestDateText(detailHtml, detailUrl);
  const parsedDates = parseFukudaDateRange(dateText);
  const description = [
    ...detailHtml.matchAll(/<div\b[^>]*class="[^"]*\bpostBody\b[^"]*"[^>]*>([\s\S]*?)<\/div>/gi),
  ]
    .flatMap((match) => [...match[1].matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)])
    .map((match) => stripTags(match[1]).replace(/\s+/g, ' ').trim())
    .filter((value) => value.length > 40)
    .slice(0, 2)
    .join('\n\n');
  // The #eyeVisual hero is a ~360px-tall strip that the web media filter rejects, so lead
  // with the artwork images in the post body and keep the hero only as a fallback.
  const heroImageUrl = extractFukudaHeroImage(detailHtml, detailUrl);
  const bodyImageUrls = finalizeImageUrls(
    [...(selectElements(detailHtml, '.postBody')[0] ?? '').matchAll(/<img\b[^>]*>/gi)]
      .map((match) => parseTagAttributes(match[0]))
      .map((attrs) => {
        const { width, height } = getImageAttributeDimensions(attrs);
        return { url: attrs.src ?? attrs['data-src'] ?? null, width, height, source: 'img' };
      })
      .filter(
        (candidate) => !candidate.height || candidate.height >= MIN_EVENT_MEDIA_SOURCE_HEIGHT_PX,
      ),
    detailUrl,
    { preserveOrder: true },
  );
  const imageUrls = bodyImageUrls.length ? bodyImageUrls : heroImageUrl ? [heroImageUrl] : [];
  const imageUrl = imageUrls[0] ?? null;
  const directionsQuery = source.directions_query ?? `${source.name}, Kyoto`;

  return {
    title,
    categories: flattenTaxonomy(source.taxonomy),
    description: description || extractGenericDescription(detailHtml),
    institution_name: source.name,
    venue_name: source.name,
    address_text: source.address_text ?? source.name,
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
    primary_image_url: imageUrl,
    image_urls: imageUrls,
    source_url: detailUrl,
    extraction_confidence: parsedDates.startDate ? 0.86 : 0.45,
  };
}

export {
  extractFukudaDetailUrls,
  extractFukudaListingUrlsBySchedule,
  extractFukudaTableValue,
  parseFukudaEnglishDateRange,
  parseFukudaDateRange,
  extractFukudaHeroImage,
  extractFukudaEvent,
};
