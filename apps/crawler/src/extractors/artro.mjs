import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { parseGenericDateRange } from '../dates.mjs';
import { stripTags } from '../html.mjs';
import { finalizeImageUrls } from '../images.mjs';
import { extractGenericDescription } from '../text-quality.mjs';

function extractArtroEvent(detailHtml, source, detailUrl) {
  const titleHtml =
    detailHtml.match(
      /<h2\b[^>]*class="[^"]*\bmainVisual__infoTitle\b[^"]*"[^>]*>([\s\S]*?)<\/h2>/i,
    )?.[1] ?? '';
  const titleParts = [...titleHtml.matchAll(/<span\b[^>]*>([\s\S]*?)<\/span>/gi)]
    .map((match) => stripTags(match[1]).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const title =
    titleParts[1] ??
    titleParts[0] ??
    stripTags(detailHtml.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '')
      .replace(/\s*-\s*ARTRO$/i, '')
      .trim();

  if (!title) {
    throw new Error('Could not extract event title from ARTRO detail page');
  }

  const dateText =
    stripTags(
      detailHtml.match(
        /<p\b[^>]*class="[^"]*\bmainVisual__infoDate\b[^"]*"[^>]*>[\s\S]*?<time[^>]*>([\s\S]*?)<\/time>/i,
      )?.[1] ??
        detailHtml.match(
          /<p\b[^>]*class="[^"]*\bsection__colExInfoDate\b[^"]*"[^>]*>[\s\S]*?<time[^>]*>([\s\S]*?)<\/time>/i,
        )?.[1] ??
        '',
    ) || 'See source page';
  const parsedDates = parseGenericDateRange(dateText);
  const mainHtml = detailHtml.slice(Math.max(0, detailHtml.indexOf('<main')));
  const description = [...mainHtml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => stripTags(match[1]).replace(/\s+/g, ' ').trim())
    .filter((value) => value.length > 80)
    .slice(0, 2)
    .join('\n\n');
  const mainVisualImageStart = detailHtml.search(/<div\b[^>]*class="[^"]*\bmainVisual__image\b/i);
  const mainVisualImageEnd = detailHtml.indexOf(
    '<!-- ////////////////////////////// mainVisual END -->',
    mainVisualImageStart,
  );
  const imageHtml =
    mainVisualImageStart >= 0 && mainVisualImageEnd > mainVisualImageStart
      ? detailHtml.slice(mainVisualImageStart, mainVisualImageEnd)
      : detailHtml;
  const imageUrls = finalizeImageUrls(
    [
      ...imageHtml.matchAll(
        /<img\b[^>]+(?:src|data-src)="([^"]*(?:\/cms_wp\/wp-content\/uploads\/|\/wp-content\/uploads\/)[^"]+)"/gi,
      ),
    ].map((match) => ({
      url: match[1],
      source: 'img',
    })),
    detailUrl,
  );

  return {
    title,
    categories: ['exhibition', 'gallery'],
    description: description || extractGenericDescription(detailHtml),
    institution_name: source.name,
    venue_name: source.name,
    address_text: source.address_text ?? source.name,
    directions_query: source.directions_query ?? `${source.name}, Kyoto`,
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
  };
}

export { extractArtroEvent };
