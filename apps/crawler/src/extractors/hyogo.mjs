import {
  buildScheduleFields,
  classifyEventTiming,
} from '../../../../packages/shared/event-schedule.mjs';
import { flattenTaxonomy } from '../../../../data/categories.mjs';
import { parseGenericDateRange, toJapanDate } from '../dates.mjs';
import { selectElements, selectorTextValues, stripTags } from '../html.mjs';
import { extractGenericImageUrls } from '../images.mjs';

function extractHyogoExhibitionItems(listingHtml) {
  return selectElements(listingHtml, '.exhibition-item');
}

function extractHyogoDateText(itemHtml, scheduleYear) {
  const text = stripTags(itemHtml).replace(/\s+/g, ' ').trim();
  const dateText = text.match(
    /(?:20\d{2}年)?\d{1,2}月\d{1,2}日[^\d]{0,20}?[-–—～〜－][^\d]{0,20}?(?:20\d{2}年)?\d{1,2}月\d{1,2}日/u,
  )?.[0];
  if (!dateText) return null;

  return /^20\d{2}年/u.test(dateText) ? dateText : `${scheduleYear}年${dateText}`;
}

function extractHyogoDetailUrls(listingHtml, listingUrl) {
  const scheduleYear = listingHtml.match(/(20\d{2})年\s*年間スケジュール/u)?.[1];
  if (!scheduleYear) return [];

  const today = toJapanDate(new Date());
  return extractHyogoExhibitionItems(listingHtml).flatMap((itemHtml, index) => {
    const dateText = extractHyogoDateText(itemHtml, scheduleYear);
    if (!dateText) return [];
    const parsedDates = parseGenericDateRange(dateText);
    if (!parsedDates.startDate) return [];
    if (
      classifyEventTiming(
        { start_date: parsedDates.startDate, end_date: parsedDates.endDate },
        today,
      ) === 'past'
    ) {
      return [];
    }
    return [`${listingUrl}#exhibition-${index}`];
  });
}

function extractHyogoEvent(detailHtml, source, detailUrl) {
  const externalId = new URL(detailUrl).hash.slice(1);
  const index = Number(externalId.match(/^exhibition-(\d+)$/)?.[1]);
  const itemHtml = extractHyogoExhibitionItems(detailHtml)[index];
  if (!itemHtml) throw new Error(`Could not find Hyogo exhibition ${index}`);

  const scheduleYear = detailHtml.match(/(20\d{2})年\s*年間スケジュール/u)?.[1];
  const dateText = extractHyogoDateText(itemHtml, scheduleYear);
  const parsedDates = parseGenericDateRange(dateText ?? '');
  const rawTitle = itemHtml.match(
    /<h3\b[^>]*class=(['"])[^'"]*\bexhibition-title\b[^'"]*\1[^>]*>([\s\S]*?)<\/h3>/i,
  )?.[2];
  const title = stripTags(
    (rawTitle ?? source.name)
      .replace(/<span\b[^>]*class=(['"])[^'"]*\bexhibition-subtitle\b[^'"]*\1[^>]*>[\s\S]*$/i, '')
      .replace(/<rt\b[^>]*>[\s\S]*?<\/rt>/gi, ''),
  )
    .replace(/\s+/g, ' ')
    .trim();
  const description = selectorTextValues(itemHtml, ['.exhibition-body']).join('\n\n').trim();
  const imageUrls = extractGenericImageUrls(itemHtml, detailUrl, { includeOgImage: false });

  return {
    external_id: externalId,
    title,
    categories: flattenTaxonomy(source.taxonomy),
    description,
    institution_name: source.name,
    venue_name: source.name,
    address_text: source.address_text ?? source.name,
    directions_query: source.directions_query ?? `${source.name}, Kobe`,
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
    primary_image_url: imageUrls[0] ?? null,
    image_urls: imageUrls,
    source_url: detailUrl,
    extraction_confidence: parsedDates.startDate ? 0.9 : 0.4,
  };
}

export {
  extractHyogoExhibitionItems,
  extractHyogoDateText,
  extractHyogoDetailUrls,
  extractHyogoEvent,
};
