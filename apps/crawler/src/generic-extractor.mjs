import { timeZoneForCity } from '../../../data/sources/source-config.mjs';
import { flattenTaxonomy } from '../../../data/categories.mjs';
import { buildScheduleFields } from '../../../packages/shared/event-schedule.mjs';
import {
  extractBestDateCandidate,
  extractFirstDateText,
  parseGenericDateRange,
  resolveOpenStartDates,
  toDateInTimeZone,
} from './dates.mjs';
import { selectorTextValues, selectorsFor } from './html.mjs';
import {
  extractConfiguredImageUrls,
  extractGenericImageUrls,
  finalizeImageUrls,
  sourceShouldSkipOgImages,
} from './images.mjs';
import {
  extractGenericDescription,
  extractGenericTitleInfo,
  resolveEventDescription,
} from './text-quality.mjs';

function extractGenericEvent(detailHtml, source, detailUrl) {
  const timezone = source.timezone ?? timeZoneForCity(source.city);
  const utcOffset = timezone === 'Asia/Hong_Kong' ? '+08:00' : '+09:00';
  const withUtcOffset = (value) => value?.replace(/(?:Z|[+-]\d{2}:\d{2})$/, utcOffset) ?? null;
  const titleInfo = extractGenericTitleInfo(detailHtml, source, detailUrl);
  const configuredDescription = selectorTextValues(detailHtml, selectorsFor(source, 'description'))
    .slice(0, 2)
    .join('\n\n');
  const configuredDateText = selectorTextValues(detailHtml, selectorsFor(source, 'date'))[0];
  const configuredImageUrls = extractConfiguredImageUrls(detailHtml, detailUrl, source);
  const today = toDateInTimeZone(new Date(), timezone);
  const pinnedSourceImageUrls = finalizeImageUrls(
    (source.image_urls ?? []).map((url) => ({ url, source: 'source-config' })),
    detailUrl,
    { preserveOrder: true },
  );
  const discoveredDate = configuredDateText
    ? null
    : extractBestDateCandidate(detailHtml, detailUrl, { today });
  const dateText = configuredDateText || discoveredDate?.text || 'See source page';
  const parsedDates =
    discoveredDate?.parsed ??
    resolveOpenStartDates(
      dateText,
      extractFirstDateText(dateText),
      parseGenericDateRange(dateText),
      today,
    );
  const imageUrls = pinnedSourceImageUrls.length
    ? pinnedSourceImageUrls
    : configuredImageUrls.length
      ? configuredImageUrls
      : extractGenericImageUrls(detailHtml, detailUrl, {
          includeOgImage: !sourceShouldSkipOgImages(source),
        });
  const directionsQuery = source.directions_query ?? `${source.name}, Kyoto`;

  const event = {
    title: titleInfo.title,
    categories: flattenTaxonomy(source.taxonomy),
    description: configuredDescription || extractGenericDescription(detailHtml),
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
    timezone,
    ...buildScheduleFields({
      startDate: parsedDates.startDate,
      endDate: parsedDates.endDate,
    }),
    calendar_starts_at: withUtcOffset(parsedDates.calendarStartsAt),
    calendar_ends_at: withUtcOffset(parsedDates.calendarEndsAt),
    primary_image_url: imageUrls[0] ?? null,
    image_urls: imageUrls,
    source_url: detailUrl,
    extraction_confidence: 0.25,
    _title_origin: titleInfo.origin,
    _title_warnings: titleInfo.warnings,
    _title_valid: titleInfo.warnings.length === 0,
    _title_candidates: titleInfo.candidates,
    _description_origin: configuredDescription ? 'configured_selector' : 'generic_fallback',
    _date_origin: configuredDateText ? 'configured_selector' : (discoveredDate?.origin ?? null),
    _date_parser: parsedDates.parserId ?? null,
  };

  return resolveEventDescription(event, source, { html: detailHtml });
}

function extractFirstImageEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const firstImageUrl = event.image_urls?.[0] ?? null;

  return {
    ...event,
    primary_image_url: firstImageUrl,
    image_urls: firstImageUrl ? [firstImageUrl] : [],
  };
}

export { extractGenericEvent, extractFirstImageEvent };
