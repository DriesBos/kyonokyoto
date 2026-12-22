import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseGenericDateRange } from '../dates.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';
import { stripTags } from '../html.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractKarimokuCommonsEvent(detailHtml, source, detailUrl) {
  const genericEvent = extractGenericEvent(detailHtml, source, detailUrl);
  const headingTitle = stripTags(detailHtml.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? '');
  // Post titles carry a 【Kyoto/Exhibition】 style category prefix.
  const title = headingTitle.replace(/^【[^】]*】\s*/u, '').trim() || genericEvent.title;
  const bodyHtml =
    detailHtml.match(
      /<div\b[^>]*class=(['"])[^'"]*\btext-wrapper\b[^'"]*\1[^>]*>([\s\S]*?)<\/div>/i,
    )?.[2] ?? '';
  const bodyLines = stripTags(bodyHtml.replace(/<br\s*\/?>/gi, '\n'))
    .split('\n')
    .map((line) => line.trim());
  // Labels at line start only, so 申込期間 (application window) never matches 期間.
  const labelledDate = ['会期', '期間', '日程', '日時']
    .map((label) =>
      bodyLines
        .map((line) => line.match(new RegExp(`^${label}\\s*[：:]\\s*(.+)$`, 'u'))?.[1])
        .find(Boolean),
    )
    .find(Boolean);
  const dateText = labelledDate
    ?.replace(
      /^((\d{4})年(\d{1,2})月)(\d{1,2})日(.*?[–—〜～\-－]\s*)(\d{1,2})日/u,
      '$1$4日$5$2年$3月$6日',
    )
    .trim();
  const parsedDates = dateText ? parseGenericDateRange(dateText) : null;
  const imageUrl = normalizeUrl(
    detailHtml.match(
      /<figure\b[^>]*class=(['"])[^'"]*\bthumb\b[^'"]*\1[^>]*>\s*<img\b[^>]*\bsrc=(['"])([^'"]+)\2/i,
    )?.[3],
    detailUrl,
  );

  return {
    ...genericEvent,
    title,
    _raw_title: headingTitle || null,
    ...(parsedDates?.startDate
      ? {
          date_text: dateText,
          start_date: parsedDates.startDate,
          end_date: parsedDates.endDate,
          ...buildScheduleFields({
            startDate: parsedDates.startDate,
            endDate: parsedDates.endDate,
          }),
          calendar_starts_at: parsedDates.calendarStartsAt,
          calendar_ends_at: parsedDates.calendarEndsAt,
        }
      : {}),
    ...(imageUrl ? { primary_image_url: imageUrl, image_urls: [imageUrl] } : {}),
  };
}

export { extractKarimokuCommonsEvent };
