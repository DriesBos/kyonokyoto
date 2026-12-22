import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseGenericDateRange } from '../dates.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';

function extractGalleryTakeTwoItems(listingHtml) {
  const payload = listingHtml.match(
    /<script\b[^>]*id=(['"])wix-warmup-data\1[^>]*>([\s\S]*?)<\/script>/i,
  )?.[2];
  if (!payload) return [];

  try {
    const warmup = JSON.parse(payload);
    return Object.values(warmup?.appsWarmupData ?? {})
      .flatMap((app) => Object.entries(app ?? {}))
      .filter(([key]) => key.endsWith('_galleryData'))
      .flatMap(([, gallery]) => gallery?.items ?? []);
  } catch {
    return [];
  }
}

function extractGalleryTakeTwoDetailUrls(listingHtml, listingUrl) {
  return extractGalleryTakeTwoItems(listingHtml)
    .filter((item) => item?.itemId && item?.mediaUrl)
    .filter((item) => !/coming soon/i.test(item?.metaData?.fileName ?? ''))
    .map((item) => `${listingUrl}#${item.itemId}`);
}

function extractGalleryTakeTwoEvent(detailHtml, source, detailUrl) {
  const eventId = new URL(detailUrl).hash.slice(1);
  const item = extractGalleryTakeTwoItems(detailHtml).find(
    (candidate) => candidate?.itemId === eventId,
  );
  const title = item?.metaData?.title?.trim() ?? source.name;
  const description = item?.metaData?.description?.trim() ?? null;
  const dateText = description?.split('\n')[0]?.trim() ?? 'See source page';
  const parsedDates = parseGenericDateRange(dateText);
  const imageUrl = item?.mediaUrl ? `https://static.wixstatic.com/media/${item.mediaUrl}` : null;

  return {
    ...extractGenericEvent('', source, detailUrl),
    external_id: eventId,
    title,
    description,
    date_text: dateText,
    start_date: parsedDates.startDate,
    end_date: parsedDates.endDate,
    ...buildScheduleFields({ startDate: parsedDates.startDate, endDate: parsedDates.endDate }),
    calendar_starts_at: parsedDates.calendarStartsAt,
    calendar_ends_at: parsedDates.calendarEndsAt,
    primary_image_url: imageUrl,
    image_urls: imageUrl ? [imageUrl] : [],
    extraction_confidence: 0.95,
  };
}

export { extractGalleryTakeTwoItems, extractGalleryTakeTwoDetailUrls, extractGalleryTakeTwoEvent };
