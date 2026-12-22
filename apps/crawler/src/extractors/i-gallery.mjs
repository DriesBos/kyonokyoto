import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { normalizeHumanDateText, parseGenericDateRange } from '../dates.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';
import { extractTagAttribute, selectElements, selectorTextValues } from '../html.mjs';
import { finalizeImageUrls } from '../images.mjs';

function normalizeIGalleryDateText(value) {
  return normalizeHumanDateText(value).replace(
    /(\d{4})年(\d{1,2})月(\d{1,2})日\s*-\s*(\d{1,2})日/u,
    '$1年$2月$3日 - $1年$2月$4日',
  );
}

function extractIGalleryOsakaEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const mainHtml = selectElements(detailHtml, 'main')[0] ?? detailHtml;
  const headings = selectorTextValues(mainHtml, ['h1', 'h2', 'h3']);
  const paragraphs = selectorTextValues(mainHtml, ['p']);
  const imageUrls = finalizeImageUrls(
    selectElements(mainHtml, 'img').map((tagHtml) => ({
      url: extractTagAttribute(tagHtml, 'src'),
      source: 'configured',
    })),
    detailUrl,
    { preserveOrder: true },
  );
  const dateCandidate = [...headings, ...paragraphs]
    .map((value) => {
      const dateText = normalizeIGalleryDateText(value);
      return { dateText, parsed: parseGenericDateRange(dateText) };
    })
    .find((candidate) => candidate.parsed.startDate && candidate.parsed.endDate);
  const dateParagraphIndex = paragraphs.findIndex(
    (value) => normalizeIGalleryDateText(value) === dateCandidate?.dateText,
  );
  const titleParts = (
    headings.length
      ? headings
      : paragraphs.slice(0, dateParagraphIndex >= 0 ? dateParagraphIndex : 2)
  )
    .filter((value) => !parseGenericDateRange(normalizeIGalleryDateText(value)).startDate)
    .slice(0, 2);
  const description = paragraphs
    .filter((value) => value.length > 40)
    .filter((value) => !parseGenericDateRange(normalizeIGalleryDateText(value)).startDate)
    .slice(0, 2)
    .join('\n\n');

  return {
    ...event,
    title: titleParts.join(' — ') || event.title,
    _title_origin: 'source_specific_extractor',
    description: description || event.description,
    primary_image_url: imageUrls[0] ?? event.primary_image_url,
    image_urls: imageUrls.length ? imageUrls : event.image_urls,
    ...(dateCandidate
      ? {
          date_text: dateCandidate.dateText,
          start_date: dateCandidate.parsed.startDate,
          end_date: dateCandidate.parsed.endDate,
          ...buildScheduleFields({
            startDate: dateCandidate.parsed.startDate,
            endDate: dateCandidate.parsed.endDate,
          }),
          calendar_starts_at: dateCandidate.parsed.calendarStartsAt,
          calendar_ends_at: dateCandidate.parsed.calendarEndsAt,
          _date_origin: 'source_specific_extractor',
          _date_parser: dateCandidate.parsed.parserId ?? null,
        }
      : {}),
  };
}

export { normalizeIGalleryDateText, extractIGalleryOsakaEvent };
