import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { extractBestDateText, parseGenericDateRange } from '../dates.mjs';
import { extractMeta, stripTags } from '../html.mjs';
import { finalizeImageUrls, getImageAttributeDimensions, parseTagAttributes } from '../images.mjs';
import { extractGenericDescription } from '../text-quality.mjs';

function extractKuramonzenEvent(detailHtml, source, detailUrl) {
  // Truncate at the "Others exhibitions" / "その他の展示会" carousel so related articles
  // (and their dates) cannot pollute extraction on either locale.
  const othersIdx = detailHtml.search(/<h2[^>]*>\s*(?:Others\s+exhibitions|その他の展示会)/i);
  const mainHtml = othersIdx >= 0 ? detailHtml.slice(0, othersIdx) : detailHtml;

  const title =
    stripTags(mainHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? '')
      .replace(/\s+/g, ' ')
      .trim() ||
    stripTags(detailHtml.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '')
      .replace(/\s*[|\-–]\s*Kuramonzen.*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();

  if (!title) {
    throw new Error('Could not extract event title from Kuramonzen detail page');
  }

  // Prefer <strong> containing a dotted YYYY.MM.DD date over generic date extraction —
  // the publication date (English "Month DD, YYYY") appears earlier in the DOM and would
  // otherwise win.
  const strongTexts = [...mainHtml.matchAll(/<strong[^>]*>([\s\S]*?)<\/strong>/gi)]
    .map((m) => stripTags(m[1]).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  // Japanese pages state the period as "2025年6月7日（土）から7月21日（月・祝）まで".
  const japaneseStrongDate =
    source.language === 'ja'
      ? strongTexts
          .find((t) => /\d{4}年\d{1,2}月\d{1,2}日/.test(t))
          ?.replace(/^[、,\s]+|[、,。\s]+$/g, '')
      : null;
  const rawDateText =
    strongTexts.find((t) => /\d{4}\.\d{1,2}\.\d{1,2}/.test(t)) ??
    japaneseStrongDate ??
    extractBestDateText(mainHtml, detailUrl);
  const parsedDates = parseGenericDateRange(rawDateText.replace(/から/g, ' - '));

  // Show the article's own images (below the title) in page order. The banner above the
  // title is the same asset as og:image, so it is only a fallback when the body has none.
  const titleIdx = mainHtml.search(/<h1\b/i);
  const backIdx = mainHtml.search(/class="[^"]*\barticle-template__back\b/i);
  const bodyHtml = mainHtml.slice(
    Math.max(titleIdx, 0),
    backIdx > titleIdx ? backIdx : mainHtml.length,
  );
  const bodyImageUrls = finalizeImageUrls(
    [...bodyHtml.matchAll(/<img\b[^>]*>/gi)].map((match) => {
      const attrs = parseTagAttributes(match[0]);
      const { width, height } = getImageAttributeDimensions(attrs);
      return { url: attrs.src ?? attrs['data-src'] ?? null, width, height, source: 'img' };
    }),
    detailUrl,
    { preserveOrder: true },
  );
  const ogImage = extractMeta(detailHtml, 'og:image');
  const imageUrls = bodyImageUrls.length
    ? bodyImageUrls
    : finalizeImageUrls(ogImage ? [{ url: ogImage, source: 'og:image' }] : [], detailUrl);

  const description = [...mainHtml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((m) => stripTags(m[1]).replace(/\s+/g, ' ').trim())
    .filter((t) => t.length > 40 && !/^\d{4}\.\d{1,2}\.\d{1,2}/.test(t))
    .slice(0, 3)
    .join('\n\n');

  return {
    title,
    categories: ['exhibition', 'gallery'],
    description: description || extractGenericDescription(mainHtml),
    institution_name: source.name,
    venue_name: source.name,
    address_text: source.address_text ?? source.name,
    directions_query: source.directions_query ?? `${source.name}, Kyoto`,
    date_text: rawDateText,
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

export { extractKuramonzenEvent };
