import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseGenericDateRange } from '../dates.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';
import { selectorTextValues } from '../html.mjs';

function extractIchionListingMetadata(sourceContext, detailUrl) {
  const detailSlug = new URL(detailUrl).pathname.split('/').filter(Boolean).at(-1);
  if (!detailSlug) return null;

  for (const listingPage of sourceContext?.listingPages ?? []) {
    const listingHtml = listingPage?.html ?? '';
    const linkIndex = listingHtml.indexOf(`href="/exhibition/${detailSlug}"`);
    if (linkIndex < 0) continue;

    const cardStart = listingHtml.lastIndexOf('<div class="exhibition"', linkIndex);
    if (cardStart < 0) continue;

    const cardHtml = listingHtml.slice(cardStart, linkIndex);
    const title = selectorTextValues(cardHtml, ['h3.title'])[0] ?? null;
    const dateText = selectorTextValues(cardHtml, ['p.date'])[0] ?? null;
    const parsed = dateText ? parseGenericDateRange(dateText) : null;

    return { title, dateText, parsed };
  }

  return null;
}

function extractIchionEvent(detailHtml, source, detailUrl, sourceContext = {}) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const listing = extractIchionListingMetadata(sourceContext, detailUrl);
  const localizedTitle =
    source.language === 'ja'
      ? listing?.title
      : event.title.replace(/\s*[|｜]\s*Exhibition$/iu, '').trim();

  return {
    ...event,
    title: localizedTitle || listing?.title || event.title,
    _title_origin: source.language === 'ja' ? 'listing_card' : 'document_title',
    ...(listing?.parsed?.startDate && listing?.parsed?.endDate
      ? {
          date_text: listing.dateText,
          start_date: listing.parsed.startDate,
          end_date: listing.parsed.endDate,
          ...buildScheduleFields({
            startDate: listing.parsed.startDate,
            endDate: listing.parsed.endDate,
          }),
          calendar_starts_at: listing.parsed.calendarStartsAt,
          calendar_ends_at: listing.parsed.calendarEndsAt,
          _date_origin: 'listing_card',
          _date_parser: listing.parsed.parserId ?? null,
        }
      : {}),
  };
}

export { extractIchionListingMetadata, extractIchionEvent };
