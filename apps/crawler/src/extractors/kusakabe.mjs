import { flattenTaxonomy } from '../../../../data/categories.mjs';
import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseGenericDateRange } from '../dates.mjs';
import { decodeHtml, stripTags } from '../html.mjs';
import { parseTagAttributes } from '../images.mjs';

function extractKusakabeEvent(detailHtml, source, detailUrl) {
  const eventHtml =
    [...detailHtml.matchAll(/<section\b[^>]*>[\s\S]*?<\/section>/gi)].find((match) =>
      /\d{4}年\s*\d{1,2}月\s*\d{1,2}日/u.test(stripTags(match[0]).normalize('NFKC')),
    )?.[0] ?? detailHtml;
  const paragraphs = [...eventHtml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => ({
      index: match.index,
      text: stripTags(match[1])
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    }))
    .filter(({ text }) => text);
  const dateParagraphIndex = paragraphs.findIndex(({ text }) =>
    /\d{4}年\s*\d{1,2}月\s*\d{1,2}日/u.test(text.normalize('NFKC')),
  );
  const dateText = paragraphs[dateParagraphIndex]?.text.normalize('NFKC') ?? 'See source page';
  const parsedDates = parseGenericDateRange(dateText);
  const title =
    paragraphs
      .slice(0, dateParagraphIndex)
      .map(({ text }) => text)
      .filter((text) => !/^Kusakabe gallery\s*$/i.test(text))
      .at(-1) ?? source.name;
  const timeText = paragraphs
    .slice(dateParagraphIndex + 1)
    .find(({ text }) => /\b\d{1,2}:\d{2}\s*[-–—]\s*\d{1,2}:\d{2}\b/.test(text))?.text;
  const [, startTime = null, endTime = null] =
    timeText?.match(/\b(\d{1,2}:\d{2})\s*[-–—]\s*(\d{1,2}:\d{2})\b/) ?? [];
  const imageTag = eventHtml.match(/<wow-image\b[^>]*data-image-info=(['"])(.*?)\1[^>]*>/i)?.[0];
  const imageInfo = imageTag ? decodeHtml(parseTagAttributes(imageTag)['data-image-info']) : null;
  let imageUrl = null;

  try {
    const uri = JSON.parse(imageInfo)?.imageData?.uri;
    imageUrl = uri ? `https://static.wixstatic.com/media/${uri}` : null;
  } catch {
    imageUrl = null;
  }

  const imageIndex = imageTag ? eventHtml.indexOf(imageTag) : -1;
  const description = paragraphs
    .filter(({ index }) => imageIndex !== -1 && index > imageIndex)
    .map(({ text }) => text)
    .join('\n\n');

  return {
    title,
    categories: flattenTaxonomy(source.taxonomy),
    description,
    institution_name: source.name,
    venue_name: source.name,
    address_text: source.address_text ?? source.name,
    directions_query: source.directions_query ?? `${source.name}, Kyoto`,
    date_text: dateText,
    start_date: parsedDates.startDate,
    end_date: parsedDates.endDate,
    start_time_text: startTime,
    end_time_text: endTime,
    is_all_day: !startTime,
    timezone: 'Asia/Tokyo',
    ...buildScheduleFields({
      startDate: parsedDates.startDate,
      endDate: parsedDates.endDate,
    }),
    calendar_starts_at:
      parsedDates.startDate && startTime
        ? `${parsedDates.startDate}T${startTime}:00+09:00`
        : parsedDates.calendarStartsAt,
    calendar_ends_at:
      parsedDates.endDate && endTime
        ? `${parsedDates.endDate}T${endTime}:00+09:00`
        : parsedDates.calendarEndsAt,
    primary_image_url: imageUrl,
    image_urls: imageUrl ? [imageUrl] : [],
    source_url: detailUrl,
    extraction_confidence: parsedDates.startDate && imageUrl ? 0.9 : 0.4,
  };
}

export { extractKusakabeEvent };
