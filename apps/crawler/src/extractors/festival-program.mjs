import { createHash } from 'node:crypto';
import {
  buildScheduleFields,
  isValidDateOnly,
} from '../../../../packages/shared/event-schedule.mjs';
import { parseGenericDateRange } from '../dates.mjs';
import { extractGenericEvent } from '../generic-extractor.mjs';
import { decodeHtml, extractTagAttribute, stripTags } from '../html.mjs';
import { extractGenericImageUrls } from '../images.mjs';
import { canonicalizeComparableUrl, extractGenericDetailUrls, normalizeUrl } from '../urls.mjs';

function festivalInlineProgramCandidates(html, source, pageUrl) {
  if (source?.slug === 'art-rhizome-kyoto') {
    return [...html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/giu)]
      .map((match) => ({
        text: stripTags(match[1]).replace(/\s+/g, ' ').trim(),
        html: match[1],
        href: source.festival?.source_url ?? pageUrl,
      }))
      .filter(
        (item) =>
          item.text &&
          /(?:\u5c55\u793a\u4f1a\u5834|Exhibition venue)\s*[:\uff1a]/iu.test(item.text),
      );
  }

  if (source?.slug === 'kyoto-youme-triennale') {
    if (/\/programme\/journey\/?$/i.test(new URL(pageUrl).pathname)) {
      const headings = [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)].map((match) => ({
        title: stripTags(match[1]).replace(/\s+/g, ' ').trim(),
        offset: match.index ?? 0,
        endOffset: (match.index ?? 0) + match[0].length,
      }));
      const dates = headings.filter((heading) => /^\d{2}\.\d{2}$/.test(heading.title));
      return dates
        .map((dateHeading, index) => {
          const nextDateOffset = dates[index + 1]?.offset ?? html.length;
          const itemHtml = html.slice(dateHeading.endOffset, nextDateOffset);
          const title = stripTags(itemHtml.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i)?.[1] ?? '')
            .replace(/\s+/g, ' ')
            .trim();
          const subtitle = stripTags(itemHtml.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i)?.[1] ?? '')
            .replace(/\s+/g, ' ')
            .trim();
          const booking = [...itemHtml.matchAll(/<a\b[^>]+href=(["'])(.*?)\1[^>]*>/gi)]
            .map((match) => normalizeUrl(match[2], pageUrl))
            .find((url) => /peatix\.com/i.test(url ?? ''));
          const paragraphs = [...itemHtml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
            .map((match) => stripTags(match[1]).replace(/\s+/g, ' ').trim())
            .filter(Boolean)
            .filter((text) => !/^(?:Details & booking|Book now)$/i.test(text));
          const text = paragraphs.join('\n') || subtitle;
          return {
            kind: 'journey',
            title,
            subtitle,
            dateText: dateHeading.title,
            text,
            html: itemHtml,
            offset: dateHeading.offset,
            href: booking ?? pageUrl,
          };
        })
        .filter((item) => item.title);
    }

    const ignoredHeadings =
      /^(?:Programme|Inst?itutional Exhibition|Edition Manifesto Exhibition|Shosei-en|J\u016bshin Kaikan|Cultural Exhibition)$/i;
    const candidates = [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>([\s\S]*?)(?=<h2\b|$)/gi)]
      .map((match) => ({
        title: stripTags(match[1]).replace(/\s+/g, ' ').trim(),
        text: stripTags(match[2]).replace(/\s+/g, ' ').trim(),
        html: `${match[1]}${match[2]}`,
        offset: match.index ?? 0,
        href: pageUrl,
      }))
      .filter((item) => item.title && !ignoredHeadings.test(item.title));
    return [...new Map(candidates.map((item) => [item.title.toLowerCase(), item])).values()];
  }

  if (source?.slug === 'kyoto-modern-architecture-festival') {
    const candidates = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)]
      .map((match) => ({
        text: stripTags(match[2]).replace(/\s+/g, ' ').trim(),
        html: match[2],
        href: normalizeUrl(extractTagAttribute(`<a ${match[1]}>`, 'href'), pageUrl),
      }))
      .filter(
        (item) => item.href && /(?:^|\s)(?:ガイドツアー|特別イベント)(?:\s|$)/u.test(item.text),
      )
      .filter((item) => /\d{1,2}\/\d{1,2}/.test(item.text))
      .filter((item) => !/[?&]basicFilter=/i.test(item.href));
    return [...new Map(candidates.map((item) => [item.href, item])).values()];
  }

  if (source?.slug === 'art-collaboration-kyoto') {
    return [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)]
      .map((match) => ({
        text: stripTags(match[2]).replace(/\s+/g, ' ').trim(),
        html: match[2],
        href: normalizeUrl(extractTagAttribute(`<a ${match[1]}>`, 'href'), pageUrl),
      }))
      .filter((item) => /\b[A-E]\d{2}\b/.test(item.text) && /\bVenue\s*:/i.test(item.text));
  }

  return [];
}

function extractFestivalProgramDetailUrls(listingHtml, listingUrl, source) {
  if (source?.festival_single_program) return [listingUrl];

  const inlinePrograms = festivalInlineProgramCandidates(listingHtml, source, listingUrl);
  if (inlinePrograms.length) {
    return inlinePrograms.map(
      (_, index) => `${listingUrl.split('#')[0]}#festival-program-${index}`,
    );
  }

  const detailUrls = extractGenericDetailUrls(listingHtml, listingUrl, source, 100).filter(
    (url) => canonicalizeComparableUrl(url) !== canonicalizeComparableUrl(listingUrl),
  );

  if (source?.slug === 'kyoto-experiment') {
    return detailUrls.filter(
      (url) => !/\/program\/(?:category|date|genre|page)\//i.test(new URL(url).pathname),
    );
  }

  return detailUrls;
}

function festivalProgramIndex(detailUrl) {
  const value = new URL(detailUrl).hash.match(/^#festival-program-(\d+)$/)?.[1];
  return value === undefined ? null : Number(value);
}

function extractInlineFestivalProgram(detailHtml, source, detailUrl) {
  const candidates = festivalInlineProgramCandidates(detailHtml, source, detailUrl.split('#')[0]);
  const index = festivalProgramIndex(detailUrl);
  const candidate = index === null ? null : candidates[index];
  if (!candidate) throw new Error(`Could not extract festival programme item from ${detailUrl}`);

  if (source.slug === 'art-rhizome-kyoto') {
    const title = candidate.text
      .split(/[\uff08(](?:\u5c55\u793a\u4f1a\u5834|Exhibition venue)\s*[:\uff1a]/iu)[0]
      .trim();
    const venueName = candidate.text
      .match(
        /[\uff08(](?:\u5c55\u793a\u4f1a\u5834|Exhibition venue)\s*[:\uff1a]\s*([^\uff09)]+)/iu,
      )?.[1]
      ?.trim();
    return {
      title,
      external_id: `artist-${index + 1}`,
      categories: ['contemporary', 'exhibition'],
      description: candidate.text,
      institution_name: venueName ?? null,
      venue_name: venueName ?? null,
      address_text: null,
      directions_query: venueName ? `${venueName}, Kyoto` : null,
      date_text: null,
      start_date: null,
      end_date: null,
      is_all_day: true,
      timezone: 'Asia/Tokyo',
      primary_image_url: null,
      image_urls: [],
      source_url: candidate.href,
      extraction_confidence: 0.65,
    };
  }

  if (source.slug === 'kyoto-youme-triennale') {
    if (candidate.kind === 'journey') {
      const year = source.festival?.start_date?.slice(0, 4);
      const [month, day] = candidate.dateText.split('.');
      const bookingDate = candidate.href.match(/journey(\d{2})(\d{2})(\d{2})/i);
      const eventDate = bookingDate
        ? `20${bookingDate[1]}-${bookingDate[2]}-${bookingDate[3]}`
        : year && month && day
          ? `${year}-${month}-${day}`
          : null;
      const imageUrls = extractGenericImageUrls(candidate.html, detailUrl);
      return {
        title: candidate.title,
        external_id: `journey-${eventDate}-${candidate.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')}`,
        categories: ['design', 'craft', 'workshop'],
        description: [candidate.subtitle, candidate.text]
          .filter(Boolean)
          .filter((value, index, values) => index === 0 || value !== values[0])
          .join('\n'),
        institution_name: null,
        venue_name: null,
        address_text: null,
        directions_query: null,
        date_text: eventDate
          ? `${eventDate.slice(5, 7)}.${eventDate.slice(8, 10)}`
          : candidate.dateText,
        start_date: eventDate,
        end_date: eventDate,
        ...buildScheduleFields({ startDate: eventDate, endDate: eventDate }),
        calendar_starts_at: eventDate,
        calendar_ends_at: eventDate,
        is_all_day: true,
        timezone: 'Asia/Tokyo',
        primary_image_url: imageUrls[0] ?? null,
        image_urls: imageUrls,
        source_url: candidate.href,
        extraction_confidence: eventDate ? 0.85 : 0.55,
      };
    }

    const before = detailHtml.slice(0, candidate.offset);
    const lastShoseien = Math.max(
      before.lastIndexOf('Shosei-en'),
      before.lastIndexOf('Sh\u014dsei-en'),
    );
    const lastJushin = Math.max(
      before.lastIndexOf('J\u016bshin Kaikan'),
      before.lastIndexOf('Jushin Kaikan'),
    );
    const venueName = lastJushin > lastShoseien ? 'J\u016bshin Kaikan' : 'Sh\u014dsei-en Garden';
    const imageUrls = extractGenericImageUrls(candidate.html, detailUrl);
    return {
      title: candidate.title,
      external_id: `programme-${index + 1}`,
      categories: ['contemporary', 'design', 'exhibition'],
      description: candidate.text,
      institution_name: venueName,
      venue_name: venueName,
      address_text: 'Higashi Hongan-ji, Kyoto',
      directions_query: `${venueName}, Kyoto`,
      date_text: null,
      start_date: null,
      end_date: null,
      is_all_day: true,
      timezone: 'Asia/Tokyo',
      primary_image_url: imageUrls[0] ?? null,
      image_urls: imageUrls,
      source_url: detailUrl.split('#')[0],
      extraction_confidence: 0.65,
    };
  }

  if (source.slug === 'kyoto-modern-architecture-festival') {
    const category = candidate.text.match(/(?:^|\s)(ガイドツアー|特別イベント)(?:\s|$)/u)?.[1];
    const categoryOffset = candidate.text.indexOf(category);
    const content = candidate.text.slice(categoryOffset + category.length).trim();
    const firstDateOffset = content.search(/\d{1,2}\/\d{1,2}/);
    const title = (firstDateOffset >= 0 ? content.slice(0, firstDateOffset) : content).trim();
    const year = source.festival?.start_date?.slice(0, 4);
    const dates = [
      ...new Set(
        [...content.matchAll(/(?<!\d)(1[0-2]|0?[1-9])\/([0-3]?\d)(?!\d)/g)]
          .map((match) =>
            year ? `${year}-${match[1].padStart(2, '0')}-${match[2].padStart(2, '0')}` : null,
          )
          .filter((date) => date && isValidDateOnly(date)),
      ),
    ];
    const startDate = dates[0] ?? null;
    const endDate = dates.at(-1) ?? startDate;
    const dateTokenPattern = String.raw`(?:1[0-2]|0?[1-9])\/(?:[0-3]?\d)(?:\s*[（(][^）)]*[）)])?`;
    const hasDateRange = new RegExp(
      `${dateTokenPattern}\s*(?:-|–|—|〜|～|to)\s*${dateTokenPattern}`,
      'iu',
    ).test(content);
    const imageUrls = extractGenericImageUrls(candidate.html, detailUrl);
    const venueName = title.match(/｜\s*([^｜]+)$/u)?.[1]?.trim() ?? null;
    return {
      title,
      external_id: `programme-${createHash('sha256').update(candidate.href).digest('hex').slice(0, 16)}`,
      categories: ['architecture', 'event'],
      description: content,
      institution_name: venueName,
      venue_name: venueName,
      address_text: null,
      directions_query: venueName ? `${venueName}, Kyoto` : null,
      date_text: dates
        .map((date) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`)
        .join(', '),
      start_date: startDate,
      end_date: endDate,
      ...buildScheduleFields({
        startDate,
        endDate,
        occurrenceDates: hasDateRange ? [] : dates,
      }),
      calendar_starts_at: startDate,
      calendar_ends_at: endDate,
      is_all_day: true,
      timezone: 'Asia/Tokyo',
      primary_image_url: imageUrls[0] ?? null,
      image_urls: imageUrls,
      source_url: candidate.href,
      extraction_confidence: startDate ? 0.8 : 0.55,
    };
  }

  const festivalYear = source?.festival?.start_date?.slice?.(0, 4) ?? '';
  const rawDateText = candidate.text.match(/^(.*?)(?=\s+[A-E]\d{2}\b)/)?.[1]?.trim() ?? '';
  const parsedDates = parseGenericDateRange(
    /\b20\d{2}\b/.test(rawDateText) ? rawDateText : `${rawDateText}, ${festivalYear}`,
  );
  const title = candidate.text
    .replace(/^.*?\b[A-E]\d{2}\s+/i, '')
    .split(/\s+(?:Artist|Venue)\s*:/i)[0]
    .trim();
  const venueName = candidate.text.match(/\bVenue\s*:\s*(.*?)(?:\s+\*|$)/i)?.[1]?.trim() ?? null;
  return {
    title,
    external_id: `whats-on-${index + 1}`,
    categories: ['contemporary', 'exhibition'],
    description: candidate.text,
    institution_name: venueName,
    venue_name: venueName,
    address_text: null,
    directions_query: venueName ? `${venueName}, Kyoto` : null,
    date_text: rawDateText || null,
    start_date: parsedDates.startDate,
    end_date: parsedDates.endDate,
    ...buildScheduleFields({ startDate: parsedDates.startDate, endDate: parsedDates.endDate }),
    calendar_starts_at: parsedDates.calendarStartsAt,
    calendar_ends_at: parsedDates.calendarEndsAt,
    is_all_day: true,
    timezone: 'Asia/Tokyo',
    primary_image_url: null,
    image_urls: [],
    source_url: candidate.href,
    extraction_confidence: parsedDates.startDate ? 0.75 : 0.55,
  };
}

function extractFestivalProgramEvent(detailHtml, source, detailUrl, sourceContext = {}) {
  if (festivalProgramIndex(detailUrl) !== null) {
    const listingHtml = sourceContext.listingPages?.find(
      (page) =>
        canonicalizeComparableUrl(page.url) === canonicalizeComparableUrl(detailUrl.split('#')[0]),
    )?.html;
    return extractInlineFestivalProgram(listingHtml ?? detailHtml, source, detailUrl);
  }

  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const modernArchitectureTitle =
    source?.slug === 'kyoto-modern-architecture-festival'
      ? decodeHtml(stripTags(detailHtml.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ''))
          .replace(/\s+[-|]\s+京都モダン建築祭.*$/u, '')
          .trim()
      : null;
  const pageText = stripTags(detailHtml).replace(/\s+/g, ' ').trim();
  const venueName =
    pageText
      .match(
        /\bVenue\s*[:\uff1a]\s*(.*?)(?=\s+(?:Duration|Price|Date|Schedule|Notes)\s*[:\uff1a]|$)/i,
      )?.[1]
      ?.trim() ?? null;
  const singleTitle =
    typeof source?.festival_single_program_title === 'string'
      ? source.festival_single_program_title.trim()
      : null;

  return {
    ...event,
    title: singleTitle || modernArchitectureTitle || event.title,
    ...(modernArchitectureTitle ? { _title_origin: 'document_title' } : {}),
    external_id: source?.festival_single_program
      ? `${source.festival?.external_id}-programme`
      : event.external_id,
    institution_name: venueName ?? event.institution_name,
    venue_name: venueName ?? event.venue_name,
    directions_query: venueName ? `${venueName}, Kyoto` : event.directions_query,
  };
}

export {
  festivalInlineProgramCandidates,
  extractFestivalProgramDetailUrls,
  festivalProgramIndex,
  extractInlineFestivalProgram,
  extractFestivalProgramEvent,
};
