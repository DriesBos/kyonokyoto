import { buildScheduleFields } from '../../../../packages/shared/event-schedule.mjs';
import { decodeHtml, extractMeta, stripTags } from '../html.mjs';
import { normalizeUrl } from '../urls.mjs';

function extractArtCollaborationKyotoDetailUrls(_listingHtml, listingUrl) {
  return [listingUrl];
}

function parseAckDateRange(dateText) {
  const months = {
    january: '01',
    jan: '01',
    february: '02',
    feb: '02',
    march: '03',
    mar: '03',
    april: '04',
    apr: '04',
    may: '05',
    june: '06',
    jun: '06',
    july: '07',
    jul: '07',
    august: '08',
    aug: '08',
    september: '09',
    sep: '09',
    sept: '09',
    october: '10',
    oct: '10',
    november: '11',
    nov: '11',
    december: '12',
    dec: '12',
  };
  const cleaned = decodeHtml(dateText)
    .replace(/\b(?:Mon|Tue|Tues|Wed|Thu|Thurs|Fri|Sat|Sun)\.?\s*/gi, '')
    .replace(/[−–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  const match = cleaned.match(
    /([A-Za-z]+)\s+(\d{1,2})\s*-\s*(?:([A-Za-z]+)\s+)?(\d{1,2}),\s*(20\d{2})/,
  );

  if (!match) {
    return {
      startDate: null,
      endDate: null,
      calendarStartsAt: null,
      calendarEndsAt: null,
    };
  }

  const [, startMonthName, startDay, endMonthName, endDay, year] = match;
  const startMonth = months[startMonthName.toLowerCase()];
  const endMonth = months[(endMonthName ?? startMonthName).toLowerCase()];

  if (!startMonth || !endMonth) {
    return {
      startDate: null,
      endDate: null,
      calendarStartsAt: null,
      calendarEndsAt: null,
    };
  }

  const startDate = `${year}-${startMonth}-${String(startDay).padStart(2, '0')}`;
  const endDate = `${year}-${endMonth}-${String(endDay).padStart(2, '0')}`;

  return {
    startDate,
    endDate,
    calendarStartsAt: `${startDate}T00:00:00+09:00`,
    calendarEndsAt: `${endDate}T23:59:59+09:00`,
  };
}

function extractAckItemLines(detailHtml, heading) {
  const escapedHeading = heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    `<h2[^>]*class="[^"]*m-item_heading[^"]*"[^>]*>\\s*${escapedHeading}\\s*<\\/h2>[\\s\\S]*?<div[^>]*class="[^"]*m-item_body[^"]*"[^>]*>\\s*<p[^>]*>([\\s\\S]*?)<\\/p>`,
    'i',
  );

  return stripTags(detailHtml.match(pattern)?.[1] ?? '')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .filter((line) => !/^Google map$/i.test(line));
}

function extractAckItemText(detailHtml, heading) {
  return extractAckItemLines(detailHtml, heading).join(' ');
}

function extractArtCollaborationKyotoEvent(detailHtml, source, detailUrl) {
  const dateText =
    extractAckItemText(detailHtml, 'Dates') ||
    stripTags(
      detailHtml.match(/alt="([^"]*Art Collaboration Kyoto[^"]*20\d{2}[^"]*)"/i)?.[1] ?? '',
    );
  const parsedDates = parseAckDateRange(dateText);
  const aboutDescription = stripTags(
    detailHtml.match(/<p[^>]*class="about-overview"[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? '',
  )
    .replace(/\s+/g, ' ')
    .trim();
  const description = aboutDescription || stripTags(extractMeta(detailHtml, 'description') ?? '');
  const venueLines = extractAckItemLines(detailHtml, 'Venue');
  const venueName = venueLines[0] ?? 'Kyoto International Conference Center';
  const addressText =
    venueLines.find((line) => /Kyoto\s+\d{3}-\d{4}\s+Japan/i.test(line)) ?? venueName;
  const ogImage = extractMeta(detailHtml, 'og:image');
  const imageUrls = ogImage ? [normalizeUrl(ogImage, detailUrl)].filter(Boolean) : [];
  const year = parsedDates.startDate?.slice(0, 4) ?? dateText.match(/20\d{2}/)?.[0] ?? '';

  return {
    title: `Art Collaboration Kyoto${year ? ` ${year}` : ''}`,
    categories: ['fair', 'art'],
    description,
    institution_name: source.name,
    venue_name: venueName || 'Kyoto International Conference Center',
    address_text: addressText || 'Takaragaike, Sakyo-ku, Kyoto 606-0001 Japan',
    directions_query: source.directions_query ?? 'Kyoto International Conference Center, Kyoto',
    date_text: dateText || 'See source page',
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
    extraction_confidence: parsedDates.startDate ? 0.8 : 0.35,
  };
}

export {
  extractArtCollaborationKyotoDetailUrls,
  parseAckDateRange,
  extractAckItemLines,
  extractAckItemText,
  extractArtCollaborationKyotoEvent,
};
