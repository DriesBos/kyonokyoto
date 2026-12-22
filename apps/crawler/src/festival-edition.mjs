import { buildScheduleFields } from '../../../packages/shared/event-schedule.mjs';
import { flattenTaxonomy } from '../../../data/categories.mjs';
import { timeZoneForCity } from '../../../data/sources/source-config.mjs';
import { upsertEventScheduleSegments } from './schedule-segments.mjs';
import { publishEvent, supabaseRequest, upsertFestivalEdition } from './db.mjs';
import { hasExtractedImage, normalizeEventImagesForSource } from './event-media.mjs';
import { extractMeta, extractTagAttribute, selectElements } from './html.mjs';
import { MAX_IMAGES_PER_EVENT, finalizeImageUrls, imageCandidateFromTag } from './images.mjs';
import { toFiniteNumber } from './source-truth.mjs';
import { upsertEventTranslations } from './translations.mjs';

function festivalEditionEventFromSource(source) {
  const festival = source?.festival;
  if (!festival || !['festival-program', 'festival-edition'].includes(source?.crawl_strategy))
    return null;

  const schedule = buildScheduleFields({
    startDate: festival.start_date,
    endDate: festival.end_date,
  });
  const imageUrls = Array.isArray(festival.image_urls)
    ? festival.image_urls.filter(Boolean)
    : festival.primary_image_url
      ? [festival.primary_image_url]
      : [];

  return {
    event_kind: 'festival',
    festival_slug: festival.slug,
    external_id: festival.external_id,
    city: source.city,
    title: festival.title,
    categories: flattenTaxonomy(source.taxonomy),
    description: festival.description ?? null,
    institution_name: source.name,
    venue_name: festival.venue_name ?? null,
    address_text: festival.address_text ?? null,
    directions_query: festival.directions_query ?? null,
    lat: toFiniteNumber(festival.lat),
    lng: toFiniteNumber(festival.lng),
    date_text: festival.date_text,
    start_date: festival.start_date,
    end_date: festival.end_date,
    start_time_text: null,
    end_time_text: null,
    is_all_day: true,
    timezone: source.timezone ?? timeZoneForCity(source.city),
    ...schedule,
    calendar_starts_at: null,
    calendar_ends_at: null,
    ...(imageUrls.length
      ? { primary_image_url: imageUrls[0], image_urls: imageUrls.slice(0, MAX_IMAGES_PER_EVENT) }
      : {}),
    source_url: festival.source_url,
    extraction_confidence: 1,
  };
}

function extractFestivalEditionMedia(source, listingPages = [], festivalHomePage = null) {
  const festival = source?.festival ?? {};
  const allPages = [festivalHomePage, ...listingPages].filter(Boolean);
  const coverSelectors = festival.cover_image_selectors ?? [
    'meta[property="og:image"]',
    'header img',
    '[class*="hero"] img',
    '[class*="visual"] img',
  ];
  const programmeSelectors = festival.programme_image_selectors ?? [
    'article img',
    '[class*="program"] img',
    '[class*="programme"] img',
    '[class*="event"] img',
    '[class*="exhibition"] img',
    '[class*="card"] img',
  ];
  const pageCandidates = (page, selectors, includeOgImage = false) => {
    const html = page?.html ?? '';
    const candidates = selectors.flatMap((selector) => {
      if (/^meta\[/i.test(selector)) {
        const image = extractMeta(html, 'og:image');
        return image ? [{ url: image, source: 'og:image' }] : [];
      }
      return selectElements(html, selector).flatMap((element) =>
        [...element.matchAll(/<img\b[^>]*>/gi)].map((match) =>
          imageCandidateFromTag(match[0], 'festival-selector'),
        ),
      );
    });
    if (includeOgImage) {
      const image = extractMeta(html, 'og:image');
      if (image && !candidates.length) candidates.push({ url: image, source: 'og:image' });
    }
    const documentBase = extractTagAttribute(html.match(/<base\b[^>]*>/i)?.[0] ?? '', 'href');
    return finalizeImageUrls(candidates, documentBase ?? page?.url ?? festival.source_url, {
      preserveOrder: true,
    });
  };

  const configured = Array.isArray(festival.image_urls)
    ? festival.image_urls.filter(Boolean)
    : festival.primary_image_url
      ? [festival.primary_image_url]
      : [];
  const pageCover = allPages.flatMap((page) => pageCandidates(page, coverSelectors, true))[0];
  const cover = configured[0] ?? pageCover;
  let programmeImages = [
    ...configured.slice(1),
    ...listingPages.flatMap((page) => pageCandidates(page, programmeSelectors)),
  ];
  if (!programmeImages.length) {
    programmeImages = listingPages.flatMap((page) => pageCandidates(page, ['img']));
  }
  const secureRasterUrl = (url) =>
    url && !/\.svg(?:\?|$)/i.test(url) ? url.replace(/^http:/i, 'https:') : null;
  const secureCover = secureRasterUrl(cover);
  const uniqueProgrammeImages = [...new Set(programmeImages.map(secureRasterUrl).filter(Boolean))]
    .filter((url) => url !== secureCover)
    .slice(0, 4);
  return [...new Set([secureCover, ...uniqueProgrammeImages].filter(Boolean))].slice(
    0,
    MAX_IMAGES_PER_EVENT,
  );
}

async function persistFestivalEditionForCrawl({
  env,
  source,
  sourceId,
  rawPageId,
  upsertEdition = upsertFestivalEdition,
  upsertSegments = upsertEventScheduleSegments,
  upsertTranslations = upsertEventTranslations,
  publish = publishEvent,
  listingPages = [],
  festivalHomePage = null,
  diagnostics = null,
  userAgent = 'kyo-no-kyoto-bot/0.1',
}) {
  const editionData = festivalEditionEventFromSource(source);
  if (!editionData) return null;

  const imageUrls = extractFestivalEditionMedia(source, listingPages, festivalHomePage);
  if (imageUrls.length) {
    const normalized = await normalizeEventImagesForSource(
      { ...editionData, primary_image_url: imageUrls[0], image_urls: imageUrls },
      source,
      { env, userAgent, diagnostics },
    );
    if (hasExtractedImage(normalized)) {
      editionData.primary_image_url = normalized.primary_image_url;
      editionData.image_urls = normalized.image_urls.slice(0, MAX_IMAGES_PER_EVENT);
      editionData.image_metadata = normalized.image_metadata;
    }
  }

  const dedupeKey = `festival:${editionData.city}:${editionData.festival_slug}`;
  const festival = await upsertEdition(env, sourceId, rawPageId, editionData);
  await upsertSegments({ env, eventId: festival.id, event: editionData, request: supabaseRequest });
  const translations = await upsertTranslations(env, source, festival, editionData);
  await publish(env, festival.id);

  return {
    festival,
    editionData,
    savedEvent: {
      detailUrl: editionData.source_url,
      eventId: festival.id,
      dedupeKey,
      title: festival.title,
      eventKind: 'festival',
      translations,
    },
  };
}

export {
  festivalEditionEventFromSource,
  extractFestivalEditionMedia,
  persistFestivalEditionForCrawl,
};
