import { flattenTaxonomy } from '../../../../data/categories.mjs';
import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseGenericDateRange } from '../dates.mjs';
import { stripTags } from '../html.mjs';
import { extractGenericImageUrls } from '../images.mjs';
import { getSourceLocale } from '../locales.mjs';
import { normalizeUrl } from '../urls.mjs';

function stripHtmlComments(html) {
  return String(html ?? '').replace(/<!--[\s\S]*?-->/g, '');
}

function extractRakuMuseumDetailUrls(listingHtml, listingUrl) {
  const html = stripHtmlComments(listingHtml);
  const isEnglishExhibitionIndex = /\/e\/museum\/exhibition\//.test(new URL(listingUrl).pathname);

  if (isEnglishExhibitionIndex) {
    const tabHtml = html.match(/<ul\b[^>]*id="ex-tab"[^>]*>([\s\S]*?)<\/ul>/i)?.[1] ?? '';
    const tabUrls = [...tabHtml.matchAll(/<a\b[^>]+href=(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi)]
      .filter((match) => !/past/i.test(stripTags(match[3])))
      .map((match) => match[2])
      .filter((href) => href && href !== '#')
      .map((href) => normalizeUrl(href, listingUrl))
      .filter(Boolean);

    return [...new Set([listingUrl, ...tabUrls])];
  }

  const infoHtml =
    html.match(/<div\b[^>]*class="[^"]*\binfo\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ?? html;
  const eventUrls = [...infoHtml.matchAll(/<dd\b[^>]*>([\s\S]*?)<\/dd>/gi)]
    .map((match) => match[1])
    .filter((ddHtml) => /会\s*期/.test(stripTags(ddHtml)))
    .flatMap((ddHtml) =>
      [...ddHtml.matchAll(/<a\b[^>]+href=(["'])(.*?)\1/gi)].map((match) => match[2]),
    )
    .map((href) => normalizeUrl(href, listingUrl))
    .filter(Boolean)
    .filter((url) => /\/museum\/exhibition\//.test(new URL(url).pathname));

  return [...new Set(eventUrls)];
}

function buildRakuMuseumEvent(source, detailUrl, fields) {
  const parsedDates = parseGenericDateRange(fields.dateText);
  const directionsQuery = source.directions_query ?? `${source.name}, Kyoto`;

  return {
    title: fields.title || source.name,
    categories: flattenTaxonomy(source.taxonomy),
    description: fields.description || null,
    institution_name: source.name,
    venue_name: source.name,
    address_text: source.address_text ?? source.name,
    directions_query: directionsQuery,
    date_text: fields.dateText || 'See source page',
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
    primary_image_url: fields.imageUrl ?? null,
    image_urls: fields.imageUrl ? [fields.imageUrl] : [],
    source_url: detailUrl,
    extraction_confidence: 0.82,
  };
}

function extractRakuMuseumDateText(text) {
  const compact = text.replace(/\s+/g, ' ').trim();
  const JapaneseDate = compact.match(
    /会\s*期[:：]\s*\d{4}年\d{1,2}月\d{1,2}日[^。]+?\d{1,2}月\d{1,2}日[^。\n]*/u,
  );
  if (JapaneseDate) return JapaneseDate[0].trim();

  const parsed = parseGenericDateRange(compact);
  return parsed.startDate ? compact : null;
}

function extractRakuMuseumTabEvent(detailHtml, source, detailUrl) {
  const html = stripHtmlComments(detailHtml);
  const h4Html = html.match(/<h4\b[^>]*>([\s\S]*?)<\/h4>/i)?.[1] ?? '';
  if (!h4Html) return null;

  const spanTexts = [...h4Html.matchAll(/<span\b[^>]*>([\s\S]*?)<\/span>/gi)]
    .map((match) => stripTags(match[1]).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const dateText = spanTexts.map(extractRakuMuseumDateText).find(Boolean);
  if (!dateText) return null;

  const title = spanTexts
    .filter((text) => text !== dateText)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  const description = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => stripTags(match[1]).replace(/\s+/g, ' ').trim())
    .filter((value) => value.length > 40)
    .slice(0, 2)
    .join('\n\n');
  const firstImageUrl =
    extractGenericImageUrls(html, detailUrl, {
      includeOgImage: false,
    })[0] ?? null;

  return buildRakuMuseumEvent(source, detailUrl, {
    title,
    dateText,
    description,
    imageUrl: firstImageUrl,
  });
}

function extractRakuMuseumHomeInfoEvent(detailHtml, source, detailUrl) {
  const html = stripHtmlComments(detailHtml);
  const infoHtml =
    html.match(/<div\b[^>]*class="[^"]*\binfo\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ?? '';
  if (!infoHtml) return null;

  for (const match of infoHtml.matchAll(/<dd\b[^>]*>([\s\S]*?)<\/dd>/gi)) {
    const ddHtml = match[1];
    const text = stripTags(ddHtml);
    const dateText = extractRakuMuseumDateText(text);
    if (!dateText) continue;

    const linkHtml = ddHtml.match(/<a\b[^>]*>([\s\S]*?)<\/a>/i)?.[1] ?? '';
    const title = stripTags(linkHtml)
      .replace(/^「|」$/g, '')
      .trim();
    if (!title) continue;

    return buildRakuMuseumEvent(source, detailUrl, {
      title,
      dateText,
      description: text.replace(dateText, '').replace(title, '').trim(),
      imageUrl: null,
    });
  }

  return null;
}

function extractRakuMuseumEvent(detailHtml, source, detailUrl) {
  const siteEvent =
    getSourceLocale(source) === 'ja'
      ? extractRakuMuseumHomeInfoEvent(detailHtml, source, detailUrl)
      : extractRakuMuseumTabEvent(detailHtml, source, detailUrl);
  return siteEvent ?? null;
}

export {
  stripHtmlComments,
  extractRakuMuseumDetailUrls,
  buildRakuMuseumEvent,
  extractRakuMuseumDateText,
  extractRakuMuseumTabEvent,
  extractRakuMuseumHomeInfoEvent,
  extractRakuMuseumEvent,
};
